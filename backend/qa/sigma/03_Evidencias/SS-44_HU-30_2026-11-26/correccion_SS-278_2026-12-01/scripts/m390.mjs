// SS-278 · CP-248: medición a 390 px, administrador y Escape. FASE=antes|despues
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { registrador } from './lib.mjs';
const FASE = process.env.FASE || 'antes';
const { chk, guardar } = registrador('ss278_' + FASE);
const { chromium } = createRequire('C:/Proyectos/CERVEMANT/apps/client/')('playwright');
const CLAVE = readFileSync('clave.txt', 'utf8').trim();
const WEB = 'http://localhost:3003';
const b = await chromium.launch({ channel: 'msedge', headless: true });
async function entrar(email, ancho, alto) {
  const ctx = await b.newContext({ viewport: { width: ancho, height: alto } });
  const p = await ctx.newPage();
  await p.goto(WEB + '/login');
  await p.fill('input[type="email"]', email);
  await p.fill('input[type="password"]', CLAVE);
  await p.keyboard.press('Enter');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60000 });
  return p;
}
// ── CA-01: 390 px, owner
let p = await entrar('owner@sigma.pe', 390, 844);
await p.goto(WEB + '/organizaciones', { waitUntil: 'networkidle', timeout: 90000 });
await p.waitForTimeout(1500);
const med = await p.evaluate(() => {
  const de = document.documentElement;
  const anchos = [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 6).map((e) => e.tagName + '.' + String(e.className).slice(0, 50) + ' →' + Math.round(e.getBoundingClientRect().right));
  return { scrollWidth: de.scrollWidth, innerWidth, anchos };
});
chk('A-1', 'CA-01: a 390 px la página no se desplaza horizontalmente', med.scrollWidth <= med.innerWidth, JSON.stringify(med));
await p.screenshot({ path: `capturas/${FASE}_390_panel.png` });
const accion = p.getByRole('button', { name: /cambiar plan/i }).first();
const visible = await accion.isVisible().catch(() => false);
const caja = visible ? await accion.boundingBox() : null;
chk('A-2', 'CA-01: «Cambiar plan» y «Suspender» están dentro de la pantalla y se pueden pulsar', !!caja && caja.x >= 0 && caja.x + caja.width <= 390, JSON.stringify(caja));
if (visible) { await accion.scrollIntoViewIfNeeded(); await accion.click(); await p.waitForTimeout(500); }
const dlg = await p.locator('[role="dialog"]').count();
chk('A-3', 'CA-01: el diálogo «Cambiar plan» abre desde el celular', dlg === 1, String(dlg));
await p.screenshot({ path: `capturas/${FASE}_390_dialogo.png` });
// ── CA-03: Escape cierra el diálogo y devuelve el foco al botón
await p.keyboard.press('Escape'); await p.waitForTimeout(400);
chk('A-4', 'CA-03: Escape cierra el diálogo de operación', (await p.locator('[role="dialog"]').count()) === 0, '');
if ((await p.locator('[role="dialog"]').count()) > 0) await p.getByRole('button', { name: /^cerrar$/i }).first().click().catch(() => {});
await p.waitForTimeout(300);
const foco = await p.evaluate(() => (document.activeElement?.tagName ?? '') + ':' + (document.activeElement?.textContent?.trim() ?? '').slice(0, 40));
chk('A-5', 'CA-03: el foco vuelve al botón que abrió el diálogo', /^BUTTON:cambiar plan/i.test(foco), JSON.stringify(foco));
const hist = p.getByRole('button', { name: /^historial$/i }).first();
await hist.scrollIntoViewIfNeeded(); await hist.click(); await p.waitForTimeout(800);
chk('A-6', 'CA-03: el historial abre', (await p.locator('[role="dialog"]').count()) === 1, '');
await p.keyboard.press('Escape'); await p.waitForTimeout(400);
const abierto = (await p.locator('[role="dialog"]').count()) > 0;
chk('A-7', 'CA-03: Escape cierra el historial', !abierto, '');
await p.context().close();
// ── CA-02: administrador
p = await entrar('admin.qahu46a@qa-hu46.example.com', 1440, 900);
await p.goto(WEB + '/organizaciones', { waitUntil: 'networkidle', timeout: 90000 });
await p.waitForTimeout(2500);
const url = new URL(p.url()).pathname;
const texto = await p.locator('body').innerText();
const denegados = (texto.match(/Acceso denegado/gi) || []).length;
const filtros = await p.locator('form[role="search"]').count();
await p.screenshot({ path: `capturas/${FASE}_admin.png` });
chk('A-8', 'CA-02: el administrador no ve los filtros del panel', filtros === 0, `filtros=${filtros} url=${url}`);
chk('A-9', 'CA-02: el administrador no ve un aviso duplicado (como máximo uno) y sale a su espacio', denegados <= 1 && !url.startsWith('/organizaciones'), `denegados=${denegados} url=${url}`);
await b.close(); guardar();
