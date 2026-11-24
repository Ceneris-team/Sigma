// Captura del reporte HTML de la reprueba de DEF-22 (SIG-436), 24/11/2026. Uso: node capture_reprueba.mjs
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = path.resolve('..', '03_Evidencias', 'HU-31', 'reprueba_2026-11-24');
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 });
await page.goto(pathToFileURL(path.join(dir, '' + (process.argv[2] ?? 'DEF-22_endpoints-publicos_reporte.html') + '')).href);
const filas = Number(process.argv[4] ?? 0); // 0 = todo el reporte; N = resumen y primeras N filas
const bottom = await page.evaluate((n) => {
  const tr = [...document.querySelectorAll('tbody tr')];
  const ult = n && tr.length > n ? tr[n - 1] : [...document.querySelectorAll('table')].pop() ?? document.body;
  return ult.getBoundingClientRect().bottom + window.scrollY;
}, filas);
await page.screenshot({ path: path.join(dir, '' + (process.argv[3] ?? 'EV-HU31-11_captura-reprueba-DEF-22.png') + ''), fullPage: true,
  clip: { x: 0, y: 0, width: 900, height: Math.ceil(bottom) + 8 } });
await browser.close();
