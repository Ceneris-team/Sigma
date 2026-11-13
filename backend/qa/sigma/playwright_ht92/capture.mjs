// Capturas recortadas de los informes HTML de HT-92. Uso: node capture.mjs
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = path.resolve('..', '03_Evidencias', 'HT-92');
const browser = await chromium.launch({ channel: 'msedge' });

// Jest: título, resumen y las primeras 12 pruebas (sin tocar ningún resultado).
{
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(path.join(dir, 'reporte-qa.html')).href);
  // Extracto: el resumen con los contadores de las 68 y las primeras filas de
  // la suite de QA. Las otras suites solo se ocultan en la imagen.
  await page.evaluate(() => {
    for (const s of document.querySelectorAll('.suite'))
      if (!s.textContent.includes('qa-ht92-justificaciones')) {
        s.style.display = 'none';
        if (s.nextElementSibling?.tagName === 'TABLE') s.nextElementSibling.style.display = 'none';
      }
  });
  const bottom = await page.evaluate(() => {
    const filas = [...document.querySelectorAll('tr.passed, tr.failed, tr.pending')].filter((f) => f.offsetParent);
    return filas[Math.min(12, filas.length) - 1].getBoundingClientRect().bottom + window.scrollY;
  });
  await page.screenshot({
    path: path.join(dir, 'EV-CP-087_captura-informe-jest.png'),
    fullPage: true,
    clip: { x: 0, y: 0, width: 900, height: Math.ceil(bottom) + 2 },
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
    path: path.join(dir, 'EV-CP-097_captura-informe-playwright.png'),
    fullPage: true,
    clip: { x: 0, y: 0, width: 1000, height: Math.ceil(bottom) + 10 },
  });
}
await browser.close();
