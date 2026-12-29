import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { once } from "node:events";
import {
  crearFixtures,
  usuario,
  nombres,
  todosModulos,
  proyectoId,
  fichaId,
} from "./ht26-fixtures.mjs";
import { probarNavegacionGases } from "./ss16-casos.mjs";
// Navegador real + Next real + API aislada con fixtures. No accede a la BD.
const root = path.resolve(import.meta.dirname, "../..");
const require = createRequire(path.join(root, "backend/package.json"));
const { chromium } = require("playwright");
const webPort = Number(process.env.HT26_WEB_PORT ?? 3100);
const apiPort = Number(process.env.HT26_API_PORT ?? 3101);
const origin = `http://127.0.0.1:${webPort}`;
const historia = process.env.UNIFICACION_HISTORIA ?? "HT-26 / SIG-65";
const output = path.join(root, process.env.UNIFICACION_OUTPUT ?? "output/ht26");
const informe = path.join(root, process.env.UNIFICACION_INFORME ?? "docs/arquitectura/HT-26_e2e.json");
fs.mkdirSync(output, { recursive: true });
const fixtures = crearFixtures();
const api = http.createServer((req, res) => {
  fixtures.atender(req, res).catch((error) => {
    res.writeHead(500);
    res.end(String(error));
  });
});
{
  api.listen(apiPort, "127.0.0.1");
  await once(api, "listening");
}
const log = fs.openSync(path.join(output, "next.log"), "w");
const entorno = {
  ...process.env,
  BACKEND_INTERNAL_URL: `http://127.0.0.1:${apiPort}`,
  NEXT_PUBLIC_API_URL: "/api",
  SIGMA_NEXT_DIST_DIR: process.env.UNIFICACION_DIST ?? ".next-ht26",
  NEXT_TELEMETRY_DISABLED: "1",
  NEXT_FONT_GOOGLE_MOCKED_RESPONSES: path.join(
    root,
    "scripts/qa/ht26-fonts.cjs",
  ),
};
const opcionesProceso = {
    cwd: path.join(root, "frontend"),
    windowsHide: true,
    env: entorno,
    stdio: ["ignore", log, log],
};
const cliNext = path.join(root, "frontend/node_modules/next/dist/bin/next");
const produccion = process.env.UNIFICACION_MODO === "production";
const reutilizarBuild = process.env.UNIFICACION_REUTILIZAR_BUILD === "1";
let next;
const resultados = [];
function guardarAvance() {
  fs.writeFileSync(informe, JSON.stringify({
    historia, fecha: new Date().toISOString(), estado: "en_curso",
    alcance: "Next y navegador reales, API aislada con fixtures.",
    casosEjecutados: resultados.length, resultados,
  }, null, 2) + "\n");
}
guardarAvance();
let browser;
let secuencia = 0;
async function sesion(codigo = "CV", rol = "monitorista", opciones = {}) {
  const motor = opciones.motor ?? "excel_plantilla";
  fixtures.flags.set(codigo, {
    motor,
    modulos: opciones.modulos ?? todosModulos,
    agente: opciones.agente,
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    serviceWorkers: "block",
    acceptDownloads: true,
  });
  await context.route('https://fonts.googleapis.com/**', ruta => ruta.abort());
  const actor = usuario(codigo, rol, motor);
  const payload = {
    sub: `${actor.id}-${++secuencia}`,
    programaCodigo: codigo,
    rolNombre: rol,
    exp: Math.floor(Date.now() / 1000) + 3600,
  };
  const token = `e2e.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.fixture`;
  if (!opciones.login) await context.addCookies([
    {
      name: "sigma_token",
      value: token,
      url: origin,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  if (!opciones.login) await context.addInitScript(
    ({ actor }) => {
      localStorage.setItem("sigma_user", JSON.stringify(actor));
      localStorage.setItem(
        "sigma_permisos",
        JSON.stringify({
          campo: [
            "fichas_crear",
            "fichas_revisar",
            "fichas_ver",
            "fichas_editar",
          ],
        }),
      );
      localStorage.setItem(
        "sigma:programa-activo",
        JSON.stringify({
          codigo: actor.programa.codigo,
          nombre: actor.programa.nombre,
          esDemo: false,
          plantillaCodigo: null,
        }),
      );
    },
    { actor },
  );
  const page = await context.newPage();
  if (opciones.login) {
    const permisos = { campo: ["gases_consultar"] };
    await page.route("**/api/auth/login", async route => {
      await context.addCookies([{ name: "sigma_token", value: token, url: origin, httpOnly: true }]);
      await route.fulfill({ json: { usuario: actor, expiresIn: 3600 } });
    });
    await page.route("**/api/auth/permisos", route => route.fulfill({ json: permisos }));
    await page.route("**/api/auth/me", route => route.fulfill({ json: { usuario: actor, permisos } }));
  }
  page.setDefaultTimeout(30000);
  page.setDefaultNavigationTimeout(120000);
  const errores = [];
  page.on("pageerror", (error) => errores.push(error.message));
  const ir = async (ruta) => {
    const r = await page.goto(`${origin}/espacios/${codigo}${ruta}`, { waitUntil: 'domcontentloaded' });
    assert.ok(r.status() < 400, `${ruta}: HTTP ${r.status()}`);
  };
  return { context, page, ir, errores, origin };
}
async function caso(nombre, ejecutar) {
  if (process.env.HT26_CASO && !nombre.includes(process.env.HT26_CASO)) return;
  console.log(`E2E: ${nombre}`);
  const inicio = Date.now();
  try {
    await ejecutar();
    resultados.push({ nombre, correcto: true, ms: Date.now() - inicio });
  } catch (error) {
    resultados.push({
      nombre,
      correcto: false,
      ms: Date.now() - inicio,
      error: error.stack,
    });
    console.error(String(error));
  }
  guardarAvance();
}
try {
  if (produccion && !reutilizarBuild) {
    console.log('E2E: compilando el frontend de producción con API aislada');
    const compilacion = spawn(process.execPath, [cliNext, 'build'], opcionesProceso);
    const [codigo] = await once(compilacion, 'exit');
    if (codigo !== 0) throw new Error(`Build de preparación fallido (${codigo}). Consultar ${output}/next.log`);
  }
  if (produccion && reutilizarBuild) {
    const buildId = path.join(root, 'frontend', entorno.SIGMA_NEXT_DIST_DIR, 'BUILD_ID');
    if (!fs.existsSync(buildId)) throw new Error('No existe el build de producción solicitado para el retest.');
    console.log(`E2E: reutilizando build de producción ${fs.readFileSync(buildId, 'utf8').trim()}`);
  }
  next = spawn(process.execPath, [cliNext, ...(produccion ? ['start'] : ['dev', '--webpack']), '--hostname', '127.0.0.1', '-p', String(webPort)], opcionesProceso);
  {
    const plazo = Date.now() + 180000;
    while (true) {
      try {
        const r = await fetch(`${origin}/login`, {
          signal: AbortSignal.timeout(5000),
        });
        if (r.ok) break;
      } catch (error) {
        if (error.cause?.code === "EACCES" || error.code === "EACCES")
          throw new Error(
            "El entorno bloquea las conexiones HTTP locales (EACCES); E2E sin ejecutar.",
            { cause: error },
          );
      }
      if (next.exitCode !== null || Date.now() > plazo)
        throw new Error(`Next no inició. Consultar ${output}/next.log`);
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  const ejecutable =
    process.env.HT26_CHROMIUM ??
    [
      chromium.executablePath(),
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
      "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    ].find((f) => fs.existsSync(f));
  browser = await chromium.launch({
    ...(ejecutable ? { executablePath: ejecutable } : {}),
    headless: true,
  });
  await probarNavegacionGases({ caso, sesion, output });
  for (const [slug] of nombres)
    await caso(`formulario ${slug}: captura y regreso al espacio`, async () => {
      const { context, page, ir, errores } = await sesion();
      try {
        await ir(`/campo/${slug}?proyectoId=${proyectoId}`);
        await page
          .getByRole("button", { name: "REGRESAR", exact: true })
          .waitFor();
        assert.ok(
          (await page.locator("input, select, textarea").count()) > 10,
          "Se conservan los campos",
        );
        await page.screenshot({ path: path.join(output, `formulario-${slug}.png`) });
        await page
          .getByRole("button", { name: "REGRESAR", exact: true })
          .click();
        await page.waitForURL(
          `**/espacios/CV/cadenas?proyectoId=${proyectoId}`,
        );
        assert.deepEqual(errores, []);
      } finally {
        await context.close();
      }
    });
  for (const codigo of ["CV", "OTRO-TENANT"])
    await caso(`menú por flags en ${codigo}`, async () => {
      const { context, page, ir } = await sesion(codigo, "monitorista", {
        modulos: ["campo", "cadenas", "mi_firma"],
      });
      try {
        await ir("/cadenas");
        await page
          .locator(`aside a[href='/espacios/${codigo}/mi-firma']`)
          .waitFor();
        assert.equal(
          await page.locator('aside a[href$="/analisis-datos"]').count(),
          0,
        );
        assert.equal(
          await page.locator('aside a[href$="/firmar-cadenas"]').count(),
          0,
        );
        const enlaces = await page
          .locator("aside a")
          .evaluateAll((a) => a.map((e) => e.getAttribute("href")));
        assert.ok(enlaces.every((h) => h.startsWith(`/espacios/${codigo}/`)));
        await page.screenshot({ path: path.join(output, `tenant-${codigo}.png`) });
      } finally {
        await context.close();
      }
    });
  await caso("proxy bloquea URL de módulo apagado", async () => {
    const { context, page } = await sesion("SIN-ANALISIS", "monitorista", {
      modulos: ["campo", "cadenas"],
    });
    try {
      const r = await page.goto(
        `${origin}/espacios/SIN-ANALISIS/analisis-datos`,
      );
      assert.equal(r.status(), 404);
    } finally {
      await context.close();
    }
  });
  await caso(
    "gabinete conserva revisión, sin pestañas de monitorista",
    async () => {
      const { context, page, ir, errores } = await sesion("CV", "gabinete");
      try {
        await ir("/cadenas?tab=revision");
        await page
          .getByRole("button", { name: "Pendientes", exact: true })
          .waitFor();
        assert.equal(
          await page
            .getByRole("button", { name: "Seguimiento", exact: true })
            .count(),
          0,
        );
        assert.equal(
          await page
            .getByRole("button", { name: "Fichas", exact: true })
            .count(),
          0,
        );
        assert.deepEqual(errores, []);
      } finally {
        await context.close();
      }
    },
  );
  await caso(
    "informes apagado se oculta también dentro de Cadenas",
    async () => {
      const { context, page, ir } = await sesion("SIN-INFORMES", "gabinete", {
        modulos: ["cadenas", "campo"],
      });
      try {
        await ir("/cadenas?tab=revision&vista=informes");
        await page
          .getByRole("button", { name: "Pendientes", exact: true })
          .waitFor();
        assert.equal(
          await page
            .getByRole("button", { name: "Informes", exact: true })
            .count(),
          0,
        );
        assert.equal(
          await page.getByText("Mis informes", { exact: true }).count(),
          0,
        );
      } finally {
        await context.close();
      }
    },
  );
  await caso(
    "guardar borrador de polvo mantiene DTO, endpoint y navegación",
    async () => {
      const { context, page, ir } = await sesion();
      try {
        await ir(`/campo/polvo?proyectoId=${proyectoId}`);
        const [req] = await Promise.all([page.waitForRequest(
          (r) =>
            r.method() === "POST" &&
            r.url().endsWith("/monitoreo/fichas/polvo"),
        ), page
          .getByRole("button", { name: "GUARDAR BORRADOR", exact: true })
          .click()]);
        assert.equal(req.postDataJSON().accion, "borrador");
        assert.equal(req.postDataJSON().proyectoId, proyectoId);
        await page.waitForURL("**/cadenas?tab=seguimiento&vista=borradores&**");
        assert.ok(page.url().includes(`nuevo=${fichaId}`));
      } finally {
        await context.close();
      }
    },
  );
  await caso(
    "borrador offline cifrado con API desconectada y recuperación",
    async () => {
      const { context, page, ir } = await sesion();
      try {
        await ir(`/campo/polvo?proyectoId=${proyectoId}`);
        await page
          .getByRole("button", { name: "GUARDAR BORRADOR", exact: true })
          .waitFor();
        // El servidor Next sigue disponible: serviceWorkers están bloqueados
        // en esta suite. Se interrumpe el API y se notifica la pérdida de red.
        const sinApi = ruta => ruta.abort("internetdisconnected");
        await context.route("**/api/**", sinApi);
        await page.evaluate(() => {
          Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
          window.dispatchEvent(new Event('offline'));
        });
        await page
          .getByRole("button", { name: "GUARDAR BORRADOR", exact: true })
          .click();
        await page.waitForFunction(() =>
          location.search.includes("nuevo=local-"),
        );
        const registros = await page.evaluate(async () => {
          const db = await new Promise((resolve, reject) => {
            const r = indexedDB.open("sigma-offline");
            r.onsuccess = () => resolve(r.result);
            r.onerror = () => reject(r.error);
          });
          return new Promise((resolve, reject) => {
            const r = db
              .transaction("registros")
              .objectStore("registros")
              .getAll();
            r.onsuccess = () => {
              db.close();
              resolve(
                r.result.map((e) => ({
                  coleccion: e.coleccion,
                  cifrado: e.datos instanceof ArrayBuffer,
                  iv: e.iv.length,
                })),
              );
            };
            r.onerror = () => reject(r.error);
          });
        });
        assert.ok(
          registros.some(
            (r) =>
              r.coleccion === "campo-plantilla-fichas" && r.cifrado && r.iv === 12,
          ),
        );
        const subida = page.waitForRequest(
          (r) =>
            r.method() === "POST" &&
            r.url().endsWith("/monitoreo/fichas/polvo"),
        );
        await context.unroute("**/api/**", sinApi);
        const [peticion] = await Promise.all([subida, page.evaluate(() => {
          Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true });
          window.dispatchEvent(new Event('online'));
        })]);
        assert.equal(peticion.postDataJSON().accion, "borrador");
      } catch (error) {
        await page.screenshot({ path: path.join(output, "offline-error.png"), fullPage: true }).catch(() => {});
        console.error(await page.locator("body").innerText().catch(() => "No se pudo leer la pantalla"));
        throw error;
      } finally {
        await context.close();
      }
    },
  );
  await caso(
    "descargas desde Informes (respuesta de API fixture, no generación PDF)",
    async () => {
      fixtures.setEstado("aprobado");
      const { context, page, ir } = await sesion("CV", "gabinete");
      try {
        await ir("/cadenas?tab=revision&vista=informes");
        await page.getByRole("button", { name: /Polvo Respirable y Sílice/ }).click();
        for (const formato of ["PDF", "Excel"]) {
          const [archivo] = await Promise.all([page.waitForEvent("download"), page
            .getByRole("button", { name: formato, exact: true })
            .first()
            .click()]);
          assert.ok(
            archivo
              .suggestedFilename()
              .endsWith(formato === "PDF" ? ".pdf" : ".xlsx"),
          );
          assert.equal(await archivo.failure(), null);
        }
      } finally {
        await context.close();
      }
    },
  );
  for (const agente of ["vibracion", "iluminacion", "sonometria"])
    await caso(`SS-50: ${agente} descarga por rutas genéricas`, async () => {
      fixtures.setEstado("aprobado");
      const { context, page, ir } = await sesion("CV", "gabinete", { agente });
      try {
        await ir("/cadenas?tab=revision&vista=informes");
        const etiqueta = { vibracion: /Vibración/, iluminacion: /Iluminación/, sonometria: /Sonometría/ }[agente];
        await page.getByRole("button", { name: etiqueta }).click();
        for (const [boton, sufijo] of [["PDF", "pdf"], ["Excel", "excel"]]) {
          const [, archivo] = await Promise.all([
            page.waitForRequest(r => r.url().includes(`/export/${agente}-plantilla-${sufijo}`)),
            page.waitForEvent("download"),
            page.getByRole("button", { name: boton, exact: true }).first().click(),
          ]);
          assert.equal(await archivo.failure(), null);
          await archivo.saveAs(path.join(output, `${agente}.${sufijo === "pdf" ? "pdf" : "xlsx"}.fixture`));
        }
        await page.screenshot({ path: path.join(output, `${agente}-informes.png`), fullPage: true });
      } finally {
        await context.close();
      }
    });
  await caso("SS-50: vibración guarda por endpoint de plantilla", async () => {
    const { context, page, ir } = await sesion();
    try {
      await ir(`/campo/vibracion?proyectoId=${proyectoId}`);
      await page.getByRole('radio', { name: 'Cuerpo Completo', exact: true }).check();
      const [peticion] = await Promise.all([
        page.waitForRequest(r => r.method() === "POST" && r.url().endsWith("/monitoreo/fichas/vibracion-plantilla")),
        page.getByRole("button", { name: "GUARDAR BORRADOR", exact: true }).click(),
      ]);
      assert.equal(peticion.postDataJSON().accion, "borrador");
      await page.waitForURL(/\/espacios\/CV\/cadenas\?/);
    } finally {
      await context.close();
    }
  });
  await caso(
    "versiones históricas conservan lectura sin shell ni botones de guardado",
    async () => {
      const { context, page, ir } = await sesion("CV", "gabinete");
      try {
        await ir(
          `/campo/polvo?proyectoId=${proyectoId}&ficha_id=${fichaId}&modo=revision&version=campo&incrustado=1`,
        );
        await page.locator("fieldset[disabled]").waitFor();
        // La ficha tiene un aside informativo de su versión de agente.
        // Lo que se retira en el iframe es la navegación lateral del shell.
        assert.equal(await page.locator("aside nav").count(), 0);
        assert.equal(
          await page
            .getByRole("button", { name: /GUARDAR|APROBAR CADENA/ })
            .count(),
          0,
        );
      } finally {
        await context.close();
      }
    },
  );
  await caso("las rutas del dashboard por cliente se retiran", async () => {
    const { context, page } = await sesion();
    try {
      const r = await page.goto(`${origin}/inicioCV/nueva-ficha`);
      assert.equal(r.status(), 404);
    } finally {
      await context.close();
    }
  });
} catch (error) {
  resultados.push({
    nombre: "Preparación E2E",
    correcto: false,
    error: error.stack,
  });
} finally {
  await browser?.close();
  next?.kill();
  {
    api.closeAllConnections();
    await new Promise((resolve) => api.close(resolve));
  }
  fs.closeSync(log);
  if (!resultados.length)
    resultados.push({
      nombre: "Selección de casos",
      correcto: false,
      error: "No se seleccionó ningún caso E2E.",
    });
  const evidencia = {
    historia,
    preparacion: { produccion, reutilizarBuild, directorio: entorno.SIGMA_NEXT_DIST_DIR },
    fecha: new Date().toISOString(),
    alcance:
      "Navegador Chromium y Next reales, API aislada con fixtures; no certifica backend ni PDF productivo.",
    transporte: "HTTP TCP local",
    estado: resultados.some(
      (r) => r.nombre === "Preparación E2E" && r.error?.includes("EACCES"),
    )
      ? "bloqueada"
      : resultados.every((r) => r.correcto)
        ? "correcta"
        : "fallida",
    casosEjecutados: resultados.filter((r) => r.nombre !== "Preparación E2E")
      .length,
    resultados,
    peticiones: fixtures.peticiones.map(({ body, ...p }) => p),
  };
  fs.writeFileSync(
    informe,
    JSON.stringify(evidencia, null, 2) + "\n",
  );
  console.log(
    `E2E: ${resultados.filter((r) => r.correcto).length}/${resultados.length} correctas.`,
  );
  if (resultados.some((r) => !r.correcto)) process.exitCode = 1;
}
