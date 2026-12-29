import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import path from "node:path";

const base = "/analisis-datos";
const navegacion = "Pantallas del módulo de gases";
const pantallas = [
  ["Panel", ""],
  ["Importar", "/importar"],
  ["Jornadas", "/jornadas"],
  ["Reportes", "/reportes"],
  ["Configuración", "/configuracion"],
];
const nombreArchivo = "crowcon-ss16.csv";
const detector = { id: "00000000-0000-4000-8000-000000000016", numeroSerie: "SS16-CROWCON", marca: "Crowcon", activo: true };
const cobertura = { origen: "crowcon", cubierto: ["lecturas"], falta: [], jornadasIncompletas: [] };
const importacion = {
  id: "ss16-1",
  nombreArchivo,
  origen: "crowcon",
  tipoExport: "crowcon",
  filasImportadas: 2,
  filasTotal: 2,
  filasDuplicadas: 0,
  filasOmitidas: 0,
  createdAt: "2026-11-24T12:00:00Z",
  originalDisponible: false,
};

async function simularApiGases(page) {
  let importado = false;
  await page.route("**/api/monitoreo/analisis-datos/**", async (route) => {
    const peticion = route.request();
    const endpoint = new URL(peticion.url()).pathname.split("/analisis-datos")[1];
    let json;
    switch (endpoint) {
      case "/resumen":
        json = { importaciones: importado ? [importacion] : [], series: [], umbrales: [] };
        break;
      case "/cobertura":
        json = importado ? cobertura : null;
        break;
      case "/asistente/estado":
        json = { modelos: [], activo: null, llamadasPorPregunta: 0 };
        break;
      case "/revisar-detectores":
        json = {
          pendientes: [{ clave: "archivo:0", origen: "crowcon", numeroSerie: null, archivos: [nombreArchivo] }],
          catalogo: [detector],
        };
        break;
      case "/importar-lote": {
        const datos = peticion.postData() ?? "";
        if (peticion.method() !== "POST" || !datos.includes(`filename="${nombreArchivo}"`)) {
          await route.fulfill({ status: 400, json: { message: "Falta el CSV de prueba" } });
          return;
        }
        if (!datos.includes(detector.id)) {
          await route.fulfill({ status: 400, json: { message: "Falta el detector elegido" } });
          return;
        }
        if (/name="previsualizar"\r?\n\r?\ntrue/.test(datos)) {
          json = { requiereConfirmacion: false, advertencias: [] };
        } else {
          importado = true;
          json = {
            archivos: [{ nombreArchivo, importacion, tipoExport: "crowcon", nota: null, error: null }],
            alertas: [],
            series: [],
            limitesEquipo: [],
            cobertura,
          };
        }
        break;
      }
      default:
        json = [];
    }
    await route.fulfill({ json });
  });
}

export async function probarNavegacionGases({ caso, sesion, output }) {
  const carpeta = path.join(output, "ss16");
  for (const campo of [false, true]) {
    await caso(`SS-551 · login de monitorista ${campo ? "con" : "sin"} Campo`, async () => {
      const codigo = campo ? "CONCAMPO" : "SOLOGAS";
      const { context, page, origin, errores } = await sesion(codigo, "monitorista", {
        login: true, motor: "pdf_descriptor",
        modulos: ["inicio", "analisis_datos", ...(campo ? ["campo"] : [])],
      });
      try {
        await simularApiGases(page);
        await page.goto(origin + "/login");
        await page.locator('input[type=email]').fill('monitorista@sigma.test');
        await page.locator('input[type=password]').fill("login-sintetico");
        await page.locator('button[type=submit]').click();
        const espacio = origin + "/espacios/" + codigo;
        await page.waitForURL(espacio + (campo ? "/campo" : base), { timeout: 15000 });
        if (!campo) {
          const nav = page.getByRole("navigation", {name: navegacion});
          await nav.getByRole("link", {name:"Jornadas",exact:true}).click();
          await page.waitForURL(espacio + base + "/jornadas");
          await nav.getByRole("link", {name:"Panel",exact:true}).click();
          await page.waitForURL(espacio + base);
        }
        await page.screenshot({path:path.join(output, codigo + ".png")});
        assert.deepEqual(errores, []);
      } finally { await context.close(); }
    });
  }
  const comprobar = (nombre, ejecutar) => caso(`SS-16 / HU-09 · ${nombre}`, async () => {
    mkdirSync(carpeta, { recursive: true });
    const { context, page, ir, errores } = await sesion();
    try {
      await simularApiGases(page);
      await ejecutar(page, ir);
      assert.deepEqual(errores, [], "Errores de JavaScript en la pantalla");
    } finally {
      await context.close();
    }
  });

  await comprobar("CA1 · las cinco rutas abren desde sus pestañas y por URL", async (page, ir) => {
    await ir(base);
    const nav = page.getByRole("navigation", { name: navegacion });
    await nav.waitFor();
    assert.deepEqual(await nav.getByRole("link").allTextContents(), pantallas.map(([nombre]) => nombre));

    for (const [nombre, tramo] of pantallas) {
      const activa = nav.locator('a[aria-current="page"]').filter({ hasText: nombre });
      await nav.getByRole("link", { name: nombre, exact: true }).click();
      await page.waitForURL(`**/espacios/CV${base}${tramo}`);
      await activa.waitFor();
      await ir(base + tramo);
      await activa.waitFor();
      await page.screenshot({ path: path.join(carpeta, `ruta-${tramo.slice(1) || "panel"}.png`) });
    }
  });

  await comprobar("CA2 · Importar envía un CSV de Crowcon y muestra el lote", async (page, ir) => {
    await ir(base + "/importar");
    await page.getByRole("heading", { name: "Importar archivos de detectores", level: 2 }).waitFor();
    await page.getByRole("radio", { name: /Crowcon/ }).click();
    await page.locator('input[type="file"]').setInputFiles({
      name: nombreArchivo,
      mimeType: "text/csv",
      buffer: Buffer.from("Time,CO\n2026-11-24 08:00,0.1\n2026-11-24 08:01,0.2\n"),
    });
    const importar = page.getByRole("button", { name: "Importar lote", exact: true });
    await importar.click();
    const selector = page.getByRole("combobox", { name: "Detector del catálogo", exact: true });
    await selector.waitFor();
    assert.equal(await selector.evaluate(campo => campo.labels[0]?.textContent.trim()), "Detector del catálogo");
    await selector.selectOption(detector.id);
    await importar.click();
    await page.getByText(/2 lecturas nuevas de 2 filas/).waitFor();
    await page.getByText("Los exports importados cubren todo lo que la plataforma sabe leer.").waitFor();
    await page.screenshot({ path: path.join(carpeta, "importar-lote.png"), fullPage: true });
  });

  await comprobar("CA3 · Ayuda y glosario funciona en las cinco rutas", async (page, ir) => {
    for (const [, tramo] of pantallas) {
      await ir(base + tramo);
      const ayuda = page.getByRole("button", { name: "Ayuda y glosario" });
      await ayuda.click();
      const dialogo = page.getByRole("dialog", { name: "Ayuda y glosario" });
      const cerrar = dialogo.getByRole("button", { name: "Cerrar la ayuda" });
      await cerrar.waitFor();
      assert(await cerrar.evaluate((button) => button === document.activeElement));
      await page.keyboard.press("Tab");
      assert(await dialogo.evaluate((elemento) => elemento.contains(document.activeElement)));
      await dialogo.getByRole("tab", { name: "Preguntas frecuentes", selected: true }).waitFor();
      const glosario = dialogo.getByRole("tab", { name: "Glosario", exact: true });
      await glosario.click();
      await dialogo.getByRole("heading", { name: "Siglas y unidades" }).waitFor();
      if (tramo === "/importar") {
        await page.screenshot({ path: path.join(carpeta, "ayuda-glosario.png") });
      }
      await page.keyboard.press("Escape");
      await dialogo.waitFor({ state: "hidden" });
      await page.waitForFunction(() => document.activeElement?.textContent?.trim() === "Ayuda y glosario");
    }
  });
}
