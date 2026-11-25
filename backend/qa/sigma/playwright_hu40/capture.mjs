// SIG-657 · Capturas recortadas de los informes HTML de HU-40. Uso: node capture.mjs
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = path.resolve('..', '03_Evidencias', 'HU-40');
const browser = await chromium.launch({ channel: 'msedge' });

// Jest: cabecera con el resumen y las suites de HU-40 (sin la tabla de entorno). Oculta solo los mensajes de consola.
async function jest(archivo, salida, maxSuites = 99, filas = 0) {
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(path.join(dir, archivo)).href);
  await page.addStyleTag({ content: '.suite-consolelog, .suite-consolelog-header { display: none !important; }' });
  const bottom = await page.evaluate((n) => {
    const tablas = [...document.querySelectorAll('.suite-container')];
    const r = [...document.querySelectorAll('.test-result')];
    const t = n.filas ? r[Math.min(n.filas, r.length) - 1] : tablas[Math.min(n.maxSuites, tablas.length) - 1];
    return t.getBoundingClientRect().bottom + window.scrollY;
  }, { maxSuites, filas });
  await page.screenshot({ path: path.join(dir, salida), fullPage: true, clip: { x: 0, y: 0, width: 900, height: Math.ceil(bottom) + 4 } });
  await page.close();
}
await jest('Jest_HU-40.html', 'EV-HU40-09_captura-informe-jest.png', 99, 4); // extracto: primeras 4 de 28 filas
await jest('Jest_HU-40_con-env.html', 'EV-HU40-10_captura-jest-con-env.png', 1);

{ // Playwright: cabecera con contadores y lista completa de pruebas.
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(path.join(dir, 'playwright', 'index.html')).href);
  await page.waitForSelector('.test-file-test');
  await page.waitForTimeout(500);
  const bottom = await page.evaluate(() => {
    const i = document.querySelectorAll('.test-file-test');
    return i[i.length - 1].getBoundingClientRect().bottom + window.scrollY;
  });
  await page.screenshot({ path: path.join(dir, 'EV-HU40-11_captura-informe-playwright.png'), fullPage: true,
    clip: { x: 0, y: 0, width: 1000, height: Math.ceil(bottom) + 10 } });
}
// El recorte del historial (EV-HU40-12) se hace con Pillow en generar_informe_HU-40.py.
await browser.close();
