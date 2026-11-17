import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire('C:/Proyectos/CERVEMANT/apps/client/package.json');
export const { chromium } = require('@playwright/test');
export const pass = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs','utf8').match(/const password = '([^']+)'/)[1];
export async function abrir(usuario = 'minsur.higienista@local.test', gas = 0) {
  const b = await chromium.launch({ channel: 'msedge', headless: true });
  const ctx = await b.newContext({ viewport: { width: 1500, height: 1100 }, acceptDownloads: true });
  const p = await ctx.newPage();
  await p.goto('http://localhost:3002/login'); await p.fill('input[type="email"]', usuario); await p.fill('input[type="password"]', pass); await p.keyboard.press('Enter');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 45000 }).catch(() => {});
  await p.goto('http://localhost:3002/espacios/MINSUR/analisis-datos', { waitUntil: 'load' });
  await p.waitForFunction(() => [...document.querySelectorAll('select')].some((e) => [...e.options].some((o) => o.text.includes('QA-EQ-008 · QA SIG-373'))), null, { timeout: 60000 });
  const selEquipo = p.locator('select', { has: p.locator('option', { hasText: 'QA-EQ-008 · QA SIG-373' }) }).first();
  await selEquipo.selectOption({ label: 'QA-EQ-008 · QA SIG-373' }, { force: true }); await p.waitForTimeout(2500);
  const selGas = p.locator('select', { has: p.locator('option', { hasText: /lecturas/ }) }).last();
  await selGas.selectOption({ index: gas }, { force: true }); await p.waitForTimeout(2500);
  return { b, ctx, p };
}
export async function simular(p, valores = {}) {
  const abierto = await p.getByLabel('Modo simulación').count();
  if (!abierto) { await p.getByRole('button', { name: 'Simular escenario' }).click(); await p.waitForTimeout(1200); }
  const panel = p.getByLabel('Modo simulación');
  for (const [k, v] of Object.entries(valores)) await panel.locator(`input[name="${k}"]`).fill(String(v));
  await panel.getByRole('button', { name: 'Aplicar escenario' }).click(); await p.waitForTimeout(3500);
  return panel;
}
