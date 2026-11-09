import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

// SIG-373 · HU-07: las cuatro pestañas en un celular (375 px).
const WEB = 'http://localhost:3002';
const CLAVE = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8').match(/const password = '([^']+)'/)![1];

test('pestañas en 375 px', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, extraHTTPHeaders: { 'X-Forwarded-For': '203.0.113.90' } });
  const page = await ctx.newPage();
  await page.goto(`${WEB}/login`);
  await page.locator('input[type="email"]').fill('minsur.higienista@local.test');
  await page.locator('input[type="password"]').fill(CLAVE);
  await page.getByRole('button', { name: /Ingresar al sistema/ }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 });
  await page.goto(`${WEB}/espacios/MINSUR/analisis-datos?equipo=QA-EQ-008&gas=O2&tab=alarmas`);
  const lista = page.getByRole('tablist', { name: 'Detalle de la jornada' });
  await expect(lista).toBeVisible({ timeout: 60_000 });
  await lista.evaluate((e) => e.scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(1200);
  const anchoPagina = await page.evaluate(() => document.documentElement.scrollWidth);
  const cajas = await lista.getByRole('tab').evaluateAll((ts) => ts.map((t) => { const r = t.getBoundingClientRect(); return { t: t.textContent, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width) }; }));
  console.log(JSON.stringify({ anchoPagina, cajas }));
  await page.screenshot({ path: `${__dirname}/out/EV-HU07-07_movil-375.png` });
  await ctx.close();
});
