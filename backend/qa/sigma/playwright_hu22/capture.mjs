// Capturas recortadas de los informes HTML de HU-22. Uso: node capture.mjs
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = path.resolve('..', '03_Evidencias', 'HU-22');
const browser = await chromium.launch({ channel: 'msedge' });

{
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(path.join(dir, 'reporte-qa.html')).href);
  const bottom = await page.evaluate(() => {
    const filas = document.querySelectorAll('table tr');
    return filas[Math.min(2, filas.length - 1)].getBoundingClientRect().bottom + window.scrollY;
  });
  await page.screenshot({
    path: path.join(dir, 'EV-CP-047_captura-informe-jest.png'), fullPage: true,
    clip: { x: 0, y: 0, width: 900, height: Math.ceil(bottom) + 2 },
  });
}
{
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(path.join(dir, 'playwright', 'index.html')).href);
  await page.waitForSelector('.test-file-test');
  await page.waitForTimeout(500);
  const bottom = await page.evaluate(() => {
    const i = document.querySelectorAll('.test-file-test');
    return i[Math.min(8, i.length) - 1].getBoundingClientRect().bottom + window.scrollY;
  });
  await page.screenshot({
    path: path.join(dir, 'EV-CP-055_captura-informe-playwright.png'), fullPage: true,
    clip: { x: 0, y: 0, width: 1000, height: Math.ceil(bottom) + 10 },
  });
}
await browser.close();
