// Captura del HTML de Jest de la ronda 2 de SIG-181 (HT-16). Uso: node capture.mjs
import { chromium } from '../playwright_hu22/node_modules/@playwright/test/index.mjs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const dir = path.resolve('..', '03_Evidencias', 'HT-16', 'ronda2_2026-11-24');
const FILAS = 4;
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 });
await page.goto(pathToFileURL(path.join(dir, 'EV-HT16-R2-01_jest-config-ausencias.html')).href);
await page.waitForSelector('.test-result');
const bottom = await page.evaluate((n) => {
  const r = document.querySelectorAll('.test-result');
  return r[Math.min(n, r.length) - 1].getBoundingClientRect().bottom + window.scrollY;
}, FILAS);
await page.screenshot({ path: path.join(dir, 'EV-HT16-R2-01_captura-informe-jest.png'), fullPage: true,
  clip: { x: 0, y: 0, width: 900, height: Math.ceil(bottom) + 4 } });
await browser.close();
