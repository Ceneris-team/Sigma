import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire('C:/Proyectos/CERVEMANT/apps/client/')('playwright');
const postgres = createRequire('C:/Proyectos/Sigma/backend/')('postgres');
const sql = postgres({ host: 'localhost', port: 5435, user: 'qa', database: 'sigma_ss40', max: 1 });
const CLAVE = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8').match(/const password = '([^']+)'/)[1];
const API = 'http://localhost:3013'; const R = []; const U = 'qa.ss40.g@local.test';
const anota = (id, prueba, ok, obtenido) => { R.push({ id, prueba, ok: !!ok, obtenido }); console.log(ok ? 'OK ' : 'MAL', id, prueba, '|', obtenido); };
const b = await chromium.launch({ channel: 'msedge', headless: true });
let ip = '192.0.2.10';
const nueva = async (w = 1440, h = 900) => { const c = await b.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' }); const p = await c.newPage();
  p.resp = []; await p.route('**/auth/login', async (r) => { if (r.request().method() !== 'POST') return r.continue(); const x = await fetch(API + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: r.request().postData() }); const t = await x.text(); p.resp.push(x.status); await r.fulfill({ status: x.status, contentType: 'application/json', body: t }); });
  await p.goto('http://localhost:3002/login', { waitUntil: 'domcontentloaded', timeout: 90000 }); await p.locator('input[type=email]').waitFor({ timeout: 60000 }); await p.waitForTimeout(1500); return p; };
const entrar = async (p, e, c) => { await p.locator('input[type=email]').fill(e); await p.locator('input[type=password]').fill(c); const n = p.resp.length; await p.getByRole('button', { name: /Ingresar al sistema/ }).click(); for (let i = 0; i < 100 && p.resp.length === n; i++) await p.waitForTimeout(100); await p.waitForTimeout(900); return (await p.locator('body').innerText()).replace(/\s+/g, ' '); };
await sql`UPDATE usuarios SET intentos_fallidos=0, bloqueado_hasta=NULL WHERE email=${U}`;
try {
  const p = await nueva();
  let t = await entrar(p, U, 'Equivocada!1'); anota('UI-01', 'Contraseña incorrecta: aviso y sigue en el login', p.resp.at(-1) === 401 && /incorrect/i.test(t) && /login/.test(p.url()), `${p.resp.at(-1)}; ${(t.match(/[^.]*incorrect[^.]*/i) || [''])[0].trim().slice(-70)}`); await p.screenshot({ path: 'capturas/EV-SS40-UI01_incorrecta.png' });
  for (let k = 0; k < 4; k++) t = await entrar(p, U, 'Equivocada!1'); anota('UI-02', 'Al 5.º fallo: cuenta bloqueada con los minutos', p.resp.at(-1) === 403 && /bloquead/i.test(t) && /15 minuto/.test(t), `${p.resp.slice(0, 5)}; ${(t.match(/Cuenta bloqueada[^.]*\.[^.]*\./i) || [''])[0]}`); await p.screenshot({ path: 'capturas/EV-SS40-UI02_bloqueada.png' });
  t = await entrar(p, U, CLAVE); anota('UI-03', 'Bloqueada, la contraseña correcta no entra', p.resp.at(-1) === 403 && /bloquead/i.test(t) && /login/.test(p.url()), `${p.resp.at(-1)}, sigue en ${new URL(p.url()).pathname}`);
  ip = '192.0.2.20'; for (let k = 0; k < 30; k++) await fetch(API + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify({ email: 'no.existe@local.test', password: 'x' }) });
  t = await entrar(p, U, CLAVE); anota('UI-04', 'Límite por IP: aviso de demasiados intentos', p.resp.at(-1) === 429 && /demasiados/i.test(t), `${p.resp.at(-1)}; ${(t.match(/Demasiados[^.]*\.[^.]*\./i) || [t.slice(0, 120)])[0]}`); await p.screenshot({ path: 'capturas/EV-SS40-UI04_limite_ip.png' });
  ip = '192.0.2.30'; const m = await nueva(390, 844); t = await entrar(m, U, CLAVE); const sc = await m.evaluate(() => document.documentElement.scrollWidth - innerWidth); anota('UI-05', 'Celular (390 px): aviso visible y sin desborde', /bloquead/i.test(t) && sc <= 0, `${m.resp.at(-1)}; desborde ${sc} px`); await m.screenshot({ path: 'capturas/EV-SS40-UI05_celular.png' });
} catch (e) { anota('UI-ERR', 'error', false, e.message.slice(0, 200)); }
await b.close(); writeFileSync('ui40.json', JSON.stringify(R, null, 1)); await sql.end();
