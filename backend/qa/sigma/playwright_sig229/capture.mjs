import { chromium } from '@playwright/test';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(process.argv[2] ?? '../03_Evidencias/SIG-229');
const reports = [
  ['EV-SIG229_jest-api.html', 'EV-SIG229_captura-api.png'],
  ['playwright/index.html', 'EV-SIG229_captura-playwright.png'],
  ['EV-SIG229_regresion-defecto.html', 'EV-SIG229_captura-regresion-defecto.png'],
  ['EV-SIG229_regresion-ci.html', 'EV-SIG229_captura-regresion-ci.png'],
  ['EV-SIG229_regresion-base.html', 'EV-SIG229_captura-regresion-base.png'],
].filter(([html]) => !process.argv[3] || html.includes(process.argv[3]));

const browser = await chromium.launch({ channel: 'msedge' });
try {
  for (const [html, png] of reports) {
    const file = path.join(root, html);
    if (!(await stat(file)).size) throw new Error(`Informe vacío: ${file}`);
    const page = await browser.newPage({ viewport: { width: 1000, height: 900 }, deviceScaleFactor: 2 });
    try {
      await page.goto(pathToFileURL(file).href);
      const selector = html.startsWith('playwright/')
        ? '.test-file-test'
        : '.test-result';
      await page.locator(selector).first().waitFor();
      const bottom = await page.evaluate(({ rowSelector, playwright }) => {
        const rows = [...document.querySelectorAll(rowSelector)];
        const row = rows[Math.min(rows.length, playwright ? 8 : 4) - 1];
        return Math.min(900, Math.ceil(row.getBoundingClientRect().bottom + window.scrollY + 12));
      }, { rowSelector: selector, playwright: html.startsWith('playwright/') });
      await page.screenshot({ path: path.join(root, png), clip: { x: 0, y: 0, width: 1000, height: bottom } });
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
