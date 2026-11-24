// Capturas recortadas de los HTML de evidencia de HT-22 (SIG-273). Uso: node capture.mjs
// Usa el @playwright/test instalado en e2e/ del repo.
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const repo = path.resolve('..', '..', '..', '..');
const { chromium } = await import(pathToFileURL(path.join(repo, 'e2e', 'node_modules', '@playwright', 'test', 'index.mjs')).href);
const dir = path.resolve('..', '03_Evidencias', 'HT-22', 'SIG-273_QA_2026-11-23');

const browser = await chromium.launch({ channel: 'msedge' });

// Informes propios (suite, inventario, workflow): título, fecha y tabla de resumen.
async function capturaResumen(html, png, selector = '#resumen, table') {
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(path.join(dir, html)).href);
  const caja = await page.evaluate((sel) => {
    const t = document.querySelector(sel).getBoundingClientRect();
    const sig = document.querySelector(sel).nextElementSibling;
    const extra = sig && sig.tagName === 'P' ? sig.getBoundingClientRect().bottom : t.bottom;
    return { bottom: Math.max(t.bottom, extra) + window.scrollY, right: Math.max(t.right, document.querySelector('h1').getBoundingClientRect().right, 600) };
  }, selector);
  await page.screenshot({ path: path.join(dir, png), fullPage: true,
    clip: { x: 0, y: 0, width: Math.min(Math.ceil(caja.right) + 24, 900), height: Math.ceil(caja.bottom) + 10 } });
  await page.close();
}

await capturaResumen('suite-rls.html', 'EV-CP-187_captura-suite-rls.png');
await capturaResumen('inventario-independiente.html', 'EV-CP-188_captura-inventario-independiente.png');
await capturaResumen('mutacion-fuga.html', 'EV-CP-189_captura-fuga-inyectada.png');
await capturaResumen('autoprueba.html', 'EV-CP-190_captura-autoprueba.png');
await capturaResumen('revision-workflow.html', 'EV-CP-192_captura-revision-workflow.png');
await capturaResumen('suite-sin-rls.html', 'EV-RG-083_captura-suite-sin-rls.png');
await capturaResumen('negativos.html', 'EV-CP-191_captura-negativos.png');

if (process.argv[2] !== "--sin-jest") {
// jest-html-reporter: cabecera con contadores y primeras filas.
{
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(path.join(dir, 'regresion', 'reporte-jest-completo.html')).href);
  const bottom = await page.evaluate(() => {
    // Solo título, fecha y los dos recuadros de contadores (Suites / Tests).
    const caja = [...document.querySelectorAll('div')]
      .filter((d) => /Suites \(\d+\)/.test(d.textContent) && /Tests \(\d+\)/.test(d.textContent) && /pending/.test(d.textContent))
      .sort((a, b) => a.textContent.length - b.textContent.length)[0];
    return caja.getBoundingClientRect().bottom + window.scrollY + 8;
  });
  await page.screenshot({ path: path.join(dir, 'EV-RG-084_captura-jest-completo.png'), fullPage: true,
    clip: { x: 0, y: 0, width: 900, height: Math.ceil(bottom) + 10 } });
  await page.close();
}
}
await browser.close();
console.log('capturas listas en', dir);
