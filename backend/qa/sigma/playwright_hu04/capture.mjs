// Captura recortada del informe HTML de Jest de la reprueba de HU-04. Uso: node capture.mjs
// Extracto: resumen (41 de 41) y las 3 filas que tocan HU-04: CP-025 (2) y el
// borrador de CP-024 que guarda sin destinatario (OBS de la reprueba). Las demás
// filas solo se ocultan en la imagen; ningún resultado se modifica.
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = path.resolve('..', '03_Evidencias', 'HU-04_reprueba');
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 });
await page.goto(pathToFileURL(path.join(dir, 'EV-HU04_jest-cp-registro_2026-11-12.html')).href);
await page.waitForSelector('.test-result');
await page.evaluate(() => {
  for (const f of document.querySelectorAll('.test-result')) {
    const t = f.textContent;
    const util = t.includes('CP-025') || t.includes('guarda avances sin trabajador ni comunicacion');
    if (!util) f.style.display = 'none';
  }
});
const { bottom, right } = await page.evaluate(() => {
  const filas = [...document.querySelectorAll('.test-result')].filter((f) => f.offsetParent);
  const ult = filas[filas.length - 1].getBoundingClientRect();
  return { bottom: ult.bottom + window.scrollY, right: document.querySelector('.jesthtml-content').getBoundingClientRect().right };
});
await page.screenshot({ path: path.join(dir, 'EV-HU04_captura-informe-jest.png'), fullPage: true,
  clip: { x: 0, y: 0, width: Math.min(900, Math.ceil(right) + 8), height: Math.ceil(bottom) + 2 } });
await browser.close();
