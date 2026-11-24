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
// Navegador real + Next real + API aislada con fixtures. No accede a la BD.
const root = path.resolve(import.meta.dirname, "../..");
const require = createRequire(path.join(root, "backend/package.json"));
const { chromium } = require("playwright");
const webPort = Number(process.env.HT26_WEB_PORT ?? 3100);
const apiPort = Number(process.env.HT26_API_PORT ?? 3101);
const origin = `http://127.0.0.1:${webPort}`;
const output = path.join(root, "output/ht26");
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
  SIGMA_NEXT_DIST_DIR: ".next-ht26",
  NEXT_TELEMETRY_DISABLED: "1",
  NEXT_FONT_GOOGLE_MOCKED_RESPONSES: path.join(
    root,
    "scripts/qa/ht26-fonts.cjs",
  ),
};
const next = spawn(
  process.execPath,
  [
    path.join(root, "frontend/node_modules/next/dist/bin/next"),
    "dev",
    "--webpack",
    "--hostname",
    "127.0.0.1",
    "-p",
    String(webPort),
  ],
  {
    cwd: path.join(root, "frontend"),
    windowsHide: true,
    env: entorno,
    stdio: ["ignore", log, log],
  },
);
const resultados = [];
let browser;
let secuencia = 0;
async function sesion(codigo = "CV", rol = "monitorista", opciones = {}) {
  const motor = opciones.motor ?? "excel_plantilla";
  fixtures.flags.set(codigo, {
    motor,
    modulos: opciones.modulos ?? todosModulos,
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    serviceWorkers: "block",
    acceptDownloads: true,
  });
  const actor = usuario(codigo, rol, motor);
  const payload = {
    sub: `${actor.id}-${++secuencia}`,
    programaCodigo: codigo,
    rolNombre: rol,
    exp: Math.floor(Date.now() / 1000) + 3600,
  };
  const token = `e2e.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.fixture`;
  await context.addCookies([
    {
      name: "sigma_token",
      value: token,
      url: origin,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await context.addInitScript(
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
  page.setDefaultTimeout(30000);
  page.setDefaultNavigationTimeout(120000);
  const errores = [];
  page.on("pageerror", (error) => errores.push(error.message));
  const ir = async (ruta) => {
    const r = await page.goto(`${origin}/espacios/${codigo}${ruta}`);
    assert.ok(r.status() < 400, `${ruta}: HTTP ${r.status()}`);
  };
  return { context, page, ir, errores };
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
}
try {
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
        throw new Error("Next no inició. Consultar output/ht26/next.log");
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
        if (codigo === "OTRO-TENANT")
          await page.screenshot({
            path: path.join(output, "tenant-configurable.png"),
          });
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
        const peticion = page.waitForRequest(
          (r) =>
            r.method() === "POST" &&
            r.url().endsWith("/monitoreo/fichas/polvo"),
        );
        await page
          .getByRole("button", { name: "GUARDAR BORRADOR", exact: true })
          .click();
        const req = await peticion;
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
    "borrador offline cifrado y sincronización al recuperar conexión",
    async () => {
      const { context, page, ir } = await sesion();
      try {
        await ir(`/campo/polvo?proyectoId=${proyectoId}`);
        await page
          .getByRole("button", { name: "GUARDAR BORRADOR", exact: true })
          .waitFor();
        await context.setOffline(true);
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
              r.coleccion === "campo-cv-fichas" && r.cifrado && r.iv === 12,
          ),
        );
        const subida = page.waitForRequest(
          (r) =>
            r.method() === "POST" &&
            r.url().endsWith("/monitoreo/fichas/polvo"),
        );
        await context.setOffline(false);
        assert.equal((await subida).postDataJSON().accion, "borrador");
      } finally {
        await context.close();
      }
    },
  );
  await caso(
    "exportación PDF y Excel desde Informes mantiene contratos",
    async () => {
      const { context, page, ir } = await sesion("CV", "gabinete");
      try {
        await ir("/cadenas?tab=revision&vista=informes");
        for (const formato of ["PDF", "Excel"]) {
          const download = page.waitForEvent("download");
          await page
            .getByRole("button", { name: formato, exact: true })
            .first()
            .click();
          const archivo = await download;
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
  await caso(
    "versiones históricas conservan lectura sin shell ni botones de guardado",
    async () => {
      const { context, page, ir } = await sesion("CV", "gabinete");
      try {
        await ir(
          `/campo/polvo?proyectoId=${proyectoId}&ficha_id=${fichaId}&modo=revision&version=campo&incrustado=1`,
        );
        await page.locator("fieldset[disabled]").waitFor();
        assert.equal(await page.locator("aside").count(), 0);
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
    historia: "HT-26 / SIG-65",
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
    path.join(root, "docs/arquitectura/HT-26_e2e.json"),
    JSON.stringify(evidencia, null, 2) + "\n",
  );
  console.log(
    `E2E: ${resultados.filter((r) => r.correcto).length}/${resultados.length} correctas.`,
  );
  if (resultados.some((r) => !r.correcto)) process.exitCode = 1;
}
