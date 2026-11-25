// SIG-657 · Capturas de la ronda 3 de HU-40 (25/11). Uso: node capture_reprueba.mjs
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = path.resolve('..', '03_Evidencias', 'HU-40', 'reprueba_2026-11-25');
const browser = await chromium.launch({ channel: 'msedge' });
async function cabecera(archivo, salida, filas) {
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(path.join(dir, archivo)).href);
  await page.addStyleTag({ content: '.suite-consolelog, .suite-consolelog-header { display: none !important; }' });
  const bottom = await page.evaluate((n) => {
    const el = n ? document.querySelectorAll('.test-result')[n - 1] : document.querySelector('#summary');
    return el.getBoundingClientRect().bottom + window.scrollY;
  }, filas);
  await page.screenshot({ path: path.join(dir, salida), fullPage: true, clip: { x: 0, y: 0, width: 900, height: Math.ceil(bottom) + 6 } });
  await page.close();
}
await cabecera('Jest_HU-40_con-env.html', 'EV-HU40-23_captura-jest-con-env.png', 0);
await cabecera('Regresion_sin-base.html', 'EV-HU40-24_captura-regresion-sin-base.png', 0);
await cabecera('Regresion_con-base.html', 'EV-HU40-25_captura-regresion-con-base.png', 0);
await browser.close();
