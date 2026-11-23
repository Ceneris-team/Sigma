import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dependencyRoot = process.env.HT29_NODE_MODULES;
const requirePlaywright = createRequire(dependencyRoot
  ? resolve(dependencyRoot, '../capture-require.cjs')
  : import.meta.url);
const { chromium } = requirePlaywright('playwright');
const evidence = resolve(here, '../03_Evidencias/HT-29/HT-29-T04_2026-11-23');
const reports = [
  ['jest-nativo-sin-bd.html', '25 passed', 'EV-CP-178_captura-jest-sin-bd.png'],
  ['jest-nativo-con-postgresql.html', '35 passed', 'EV-CP-178_captura-jest-con-postgresql.png'],
];

const browser = await chromium.launch({ channel: 'msedge' });
try {
  const page = await browser.newPage({
    viewport: { width: 1120, height: 850 },
    deviceScaleFactor: 2,
  });
  for (const [report, expected, capture] of reports) {
    await page.goto(pathToFileURL(resolve(evidence, report)).href);
    const counts = await page.locator('#test-summary').innerText();
    if (!counts.includes(expected) || !counts.includes('0 failed')) {
      throw new Error('Resultado inesperado de Jest: ' + counts);
    }
    await page.locator('.jesthtml-content').screenshot({ path: resolve(evidence, capture) });
  }
} finally {
  await browser.close();
}
