// Capturas recortadas de los informes HTML de HU-08 (SIG-377). Uso: node capture.mjs
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

// RONDA=ronda2 captura solo las regresiones de esa subcarpeta.
const RONDA = process.env.RONDA ?? '';
const dir = path.resolve('..', '03_Evidencias', 'HU-08', RONDA);
const browser = await chromium.launch({ channel: 'msedge' });

// Jest (reporte-qa.html): título, resumen y la tabla de casos CP.
if (!RONDA) {
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(path.join(dir, 'reporte-qa.html')).href);
  const bottom = await page.evaluate(() => {
    // Hasta el final de la tabla «Casos del documento de pruebas» (CP-161 a CP-168).
    return document.querySelector('table').getBoundingClientRect().bottom + window.scrollY;
  });
  await page.screenshot({
    path: path.join(dir, 'EV-CP-161_captura-informe-jest.png'), fullPage: true,
    clip: { x: 0, y: 0, width: 900, height: Math.ceil(bottom) + 2 },
  });
}
// Playwright: cabecera con contadores y lista completa de pruebas.
if (!RONDA) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(path.join(dir, 'playwright', 'index.html')).href);
  await page.waitForSelector('.test-file-test');
  await page.waitForTimeout(500);
  const bottom = await page.evaluate(() => {
    const i = document.querySelectorAll('.test-file-test');
    return i[i.length - 1].getBoundingClientRect().bottom + window.scrollY;
  });
  await page.screenshot({
    path: path.join(dir, 'EV-CP-169_captura-informe-playwright.png'), fullPage: true,
    clip: { x: 0, y: 0, width: 1000, height: Math.ceil(bottom) + 10 },
  });
}
// Regresiones (si existen): resumen de cada corrida.
for (const nombre of ['regresion-con-bd', 'regresion-sin-bd']) {
  const html = path.join(dir, `${nombre}.html`);
  if (!fs.existsSync(html)) continue;
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(html).href);
  const bottom = await page.evaluate(() => {
    // Solo el título y los contadores de suites y pruebas; el detalle está en el HTML.
    const r = document.querySelector('#summary') ?? document.querySelector('#test-summary');
    return r.getBoundingClientRect().bottom + window.scrollY;
  });
  await page.screenshot({
    path: path.join(dir, `captura-${nombre}.png`), fullPage: true,
    clip: { x: 0, y: 0, width: 900, height: Math.ceil(bottom) + 2 },
  });
}
await browser.close();
