// Capturas recortadas de los informes HTML de HT-88 (SIG-818). Uso: node capture.mjs
// Solo oculta partes que no aportan (otras suites, ayudas); nunca cambia un resultado.
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = path.resolve('..', '03_Evidencias', 'HT-88');
const browser = await chromium.launch({ channel: 'msedge' });

// Jest: resumen y las primeras 14 filas de las suites de HT-88.
{
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(path.join(dir, 'reporte-qa.html')).href);
  const bottom = await page.evaluate(() => {
    const filas = [...document.querySelectorAll('tr.passed, tr.failed, tr.pending')].filter((f) => f.offsetParent);
    return filas[Math.min(14, filas.length) - 1].getBoundingClientRect().bottom + window.scrollY;
  });
  await page.screenshot({
    path: path.join(dir, 'EV-CP-104_captura-informe-jest.png'),
    fullPage: true,
    clip: { x: 0, y: 0, width: 900, height: Math.ceil(bottom) + 2 },
  });
}
// Verificaciones estáticas y de mutación: cabecera, resumen y la tabla sin las salidas desplegables.
{
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(path.join(dir, 'verificaciones.html')).href);
  await page.addStyleTag({ content: 'tr.detalle { display: none !important; }' });
  const bottom = await page.evaluate(() => document.querySelector('table').getBoundingClientRect().bottom + window.scrollY);
  await page.screenshot({
    path: path.join(dir, 'EV-CP-106_captura-verificaciones.png'),
    fullPage: true,
    clip: { x: 0, y: 0, width: 1100, height: Math.ceil(bottom) + 8 },
  });
}
// Playwright: cabecera con contadores y la lista completa de pruebas.
{
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(path.join(dir, 'playwright', 'index.html')).href);
  await page.waitForSelector('.test-file-test');
  await page.waitForTimeout(500);
  const bottom = await page.evaluate(() => {
    const i = document.querySelectorAll('.test-file-test');
    return i[i.length - 1].getBoundingClientRect().bottom + window.scrollY;
  });
  await page.screenshot({
    path: path.join(dir, 'EV-CP-113_captura-informe-playwright.png'),
    fullPage: true,
    clip: { x: 0, y: 0, width: 1000, height: Math.ceil(bottom) + 10 },
  });
}
await browser.close();
