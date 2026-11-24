import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { CLAVE, S } from './lib.mjs';
const require = createRequire('C:/Proyectos/CERVEMANT/apps/client/package.json');
const { chromium } = require('@playwright/test');
const BASE = 'http://localhost:3002/espacios/QAHU06/analisis-datos';
const b = await chromium.launch({ channel: 'msedge' });
const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'es-PE', timezoneId: 'America/Lima' });
const p = await ctx.newPage();
await p.goto('http://localhost:3002/login'); await p.fill('input[type="email"]', 'admin.qahu06@qa-hu06.example.com'); await p.fill('input[type="password"]', CLAVE); await p.keyboard.press('Enter');
await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 90000 }).catch(() => {});
const sels = () => p.locator('select').evaluateAll((l) => l.slice(0, 2).map((s) => s.options[s.selectedIndex]?.text.slice(0, 14)).join(' / '));
const out = [];
for (const [ruta, que] of [['', 'gas'], ['', 'equipo'], ['/jornadas', 'gas'], ['/reportes', 'gas']]) {
  await p.goto(BASE + ruta, { waitUntil: 'load' }); await p.getByRole('heading', { name: 'Análisis de gases' }).waitFor(); await p.waitForTimeout(6000);
  const antes = await sels();
  const sel = p.locator('select').nth(que === 'gas' ? 1 : 0);
  const op = await sel.evaluate((e) => [...e.options].map((o) => o.value));
  const nuevo = que === 'gas' ? op.find((v) => /H2S/.test(v)) : op[op.length - 1];
  await sel.selectOption(nuevo); await p.waitForTimeout(6000);
  const despues = await sels();
  const r = `${ruta || '/panel'} · cambiar ${que}: antes [${antes}] → elegí ${nuevo} → después [${despues}] · URL ${new URL(p.url()).search}`;
  out.push({ r, aplicado: que === 'gas' ? /H/.test(despues.split(' / ')[1] ?? '') && /H.S/.test(despues) : /B/.test(despues.split(' / ')[0]) });
  console.log(r, '→', out.at(-1).aplicado ? 'se aplicó' : 'NO SE APLICÓ');
  if (ruta === '' && que === 'gas') await p.screenshot({ path: S + 'capturas/EV-HU06-defecto-filtro-gas.png' });
}
writeFileSync(S + 'dbg_nav2.json', JSON.stringify(out, null, 1));
await b.close();
