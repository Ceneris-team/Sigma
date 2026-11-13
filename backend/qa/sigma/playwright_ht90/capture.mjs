// Captura recortada del informe HTML de Jest de HT-90 (SIG-828). Uso: node capture.mjs
// Solo recorta; nunca cambia un resultado.
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = path.resolve('..', '03_Evidencias', 'HT-90');
const FILAS = 8;
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 });
await page.goto(pathToFileURL(path.join(dir, 'reporte-qa.html')).href);
// La tabla «Casos del documento» lista IDs del libro de minsur (qa-cp-ia): se oculta para no mezclarlos con los de SIG.
await page.evaluate(() => {
  const h = [...document.querySelectorAll('h2')].find((e) => e.textContent.includes('Casos del documento'));
  if (!h) return;
  for (let e = h; e && !(e.tagName === 'H2' && e.textContent.includes('Detalle')); ) { const n = e.nextElementSibling; e.style.display = 'none'; e = n; }
});
const bottom = await page.evaluate((n) => {
  const filas = [...document.querySelectorAll('tr.passed, tr.failed, tr.pending')].filter((f) => f.offsetParent);
  return filas[Math.min(n, filas.length) - 1].getBoundingClientRect().bottom + window.scrollY;
}, FILAS);
await page.screenshot({
  path: path.join(dir, 'EV-CP-029_captura-informe-jest.png'),
  fullPage: true,
  clip: { x: 0, y: 0, width: 900, height: Math.ceil(bottom) + 2 },
});
await browser.close();
