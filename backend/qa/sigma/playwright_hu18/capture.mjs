import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('@playwright/test');
// Uso: node capture.mjs [carpeta de evidencias]  (por defecto, la ronda 1)
const dir = process.argv[2]
  ? path.resolve(process.argv[2])
  : fileURLToPath(new URL('../03_Evidencias/HU-18/', import.meta.url));
const browser = await chromium.launch({ channel: 'msedge' });
try {
  for (const [name, html, row, width] of [
    ['api', 'api.html', '#results-table tbody.results-table-row', 900],
    ['playwright', 'playwright/index.html', '.test-file-test', 1000],
    ['regresion-default', 'regresion-default.html', '.test-result', 900],
    ['regresion-postgres', 'regresion-postgres.html', '.test-result', 900],
  ]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 2 });
    await page.goto(pathToFileURL(path.join(dir, html)).href);
    await page.addStyleTag({ content: '#environment, #environment-header { display:none !important }' });
    if (name === 'api') {
      await page.evaluate(() => document.querySelectorAll('p').forEach(p => {
        if (p.textContent.startsWith('(Un)check')) p.style.display = 'none';
      }));
    }
    const rows = page.locator(row);
    await rows.first().waitFor({ state: 'attached' });
    // Jest: solo cabecera, resumen y 3 filas, para que la captura se lea a ancho de página.
    const filas = name.startsWith('regresion') ? 3 : 8;
    const bottom = await rows.nth(Math.min(filas, await rows.count()) - 1).evaluate(
      el => el.getBoundingClientRect().bottom + window.scrollY,
    );
    await page.screenshot({
      path: path.join(dir, `captura-${name}.png`),
      fullPage: true,
      clip: { x: 0, y: 0, width, height: Math.ceil(bottom) + 8 },
    });
    await page.close();
  }
} finally {
  await browser.close();
}
