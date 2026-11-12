// Capturas recortadas de los informes HTML de Jest de HT-03 (ronda 2). Uso: node capture.mjs
// 1) Corrida completa: resumen (151 de 151) y un extracto de filas que muestran
//    las rutas encontradas, el 403 en CV y SM, el 404 de la página y el 503.
// 2) Corrida como el CI (sin frontend): resumen y las 8 pruebas omitidas (OBS-13).
// Las demás filas solo se ocultan en la imagen; ningún resultado se modifica.
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = path.resolve('..', '03_Evidencias', 'HT-03');
const browser = await chromium.launch({ channel: 'msedge' });

async function capturar(html, png, util, max = 2) {
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(pathToFileURL(path.join(dir, html)).href);
  await page.waitForSelector('.test-result');
  await page.evaluate(([reglas, max]) => {
    const res = reglas.map((r) => new RegExp(r));
    const vistos = new Map();
    for (const f of document.querySelectorAll('.test-result')) {
      const t = f.textContent;
      const i = res.findIndex((r) => r.test(t));
      const n = vistos.get(i) ?? 0;
      // Como mucho `max` filas por regla para que el extracto se lea en el PDF.
      if (i < 0 || n >= max) f.style.display = 'none';
      else vistos.set(i, n + 1);
    }
    // Los bloques de suite que quedan sin filas visibles se ocultan.
    for (const s of document.querySelectorAll('.suite-container')) {
      const filas = [...s.querySelectorAll('.test-result')].filter((f) => f.style.display !== 'none');
      if (!filas.length) s.style.display = 'none';
    }
  }, [util, max]);
  const { bottom, right } = await page.evaluate(() => {
    const filas = [...document.querySelectorAll('.test-result')].filter((f) => f.offsetParent);
    const ult = filas[filas.length - 1].getBoundingClientRect();
    return { bottom: ult.bottom + window.scrollY, right: document.querySelector('.jesthtml-content').getBoundingClientRect().right };
  });
  await page.screenshot({ path: path.join(dir, png), fullPage: true,
    clip: { x: 0, y: 0, width: Math.min(900, Math.ceil(right) + 8), height: Math.ceil(bottom) + 2 } });
  await page.close();
}

await capturar('EV-HT03_jest-completo_2026-11-12.html', 'EV-HT03_captura-jest-completo.png', [
  'encuentra las rutas del controlador',
  'espacio CV, sin el módulo',
  'espacio SM, sin el módulo',
  'espacio MINSUR, con el módulo',
  'se reescribe a la página 404',
  'no abre gases si falla la comprobación',
], 1);
await capturar('EV-HT03_jest-sin-frontend_2026-11-12.html', 'EV-HT03_captura-jest-sin-frontend.png',
  ['la página del frontend también restringe'], 4);
await capturar('EV-HT03_jest-ronda3_2026-11-12.html', 'EV-HT03_captura-jest-ronda3.png', [
  'espacio CV, sin el módulo',
  'se reescribe a la página 404',
  'el 503 es una página HTML',
  'la página de error escapa',
  'no inyecta como HTML',
], 1);
await browser.close();
