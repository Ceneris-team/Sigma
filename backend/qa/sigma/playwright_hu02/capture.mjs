// Captura recortada del informe HTML de Jest de HU-02. Uso: node capture.mjs
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = path.resolve('..', '03_Evidencias', 'HU-02');
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 });
await page.goto(pathToFileURL(path.join(dir, 'EV-HU02_jest-hu02_2026-11-12.html')).href);
// Extracto: resumen y primeras 12 filas de la suite de QA; las otras suites solo se ocultan en la imagen.
await page.evaluate(() => {
  for (const s of document.querySelectorAll('.suite-container'))
    if (!s.textContent.includes('qa-hu02-alarmas-rango')) {
      s.style.display = 'none';
      if (s.nextElementSibling?.tagName === 'TABLE') s.nextElementSibling.style.display = 'none';
    }
});
const bottom = await page.evaluate(() => {
  const filas = [...document.querySelectorAll('.test-result')].filter((f) => f.offsetParent);
  return filas[Math.min(12, filas.length) - 1].getBoundingClientRect().bottom + window.scrollY;
});
await page.screenshot({ path: path.join(dir, 'EV-CP-014_captura-informe-jest.png'), fullPage: true,
  clip: { x: 0, y: 0, width: 900, height: Math.ceil(bottom) + 2 } });
await browser.close();

