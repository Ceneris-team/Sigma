// Capturas recortadas de los informes HTML de HU-31 (SIG-437). Uso: node capture.mjs
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = path.resolve('..', '03_Evidencias', 'HU-31');
const browser = await chromium.launch({ channel: 'msedge' });
{ // Jest: título, resumen y la tabla de casos CP.
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(path.join(dir, 'Jest_HU-31_reporte.html')).href);
  const bottom = await page.evaluate(() => document.querySelector('table').getBoundingClientRect().bottom + window.scrollY);
  await page.screenshot({ path: path.join(dir, 'EV-HU31-09_captura-informe-jest.png'), fullPage: true,
    clip: { x: 0, y: 0, width: 900, height: Math.ceil(bottom) + 2 } });
}
{ // Playwright: cabecera con contadores y lista completa de pruebas.
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(path.join(dir, 'playwright', 'index.html')).href);
  await page.waitForSelector('.test-file-test');
  await page.waitForTimeout(500);
  const bottom = await page.evaluate(() => {
    const i = document.querySelectorAll('.test-file-test');
    return i[i.length - 1].getBoundingClientRect().bottom + window.scrollY;
  });
  await page.screenshot({ path: path.join(dir, 'EV-HU31-10_captura-informe-playwright.png'), fullPage: true,
    clip: { x: 0, y: 0, width: 1000, height: Math.ceil(bottom) + 10 } });
}
await browser.close();
