// SS-44 · ¿siguen las observaciones de pantalla de la ronda del 23/11 (OBS-105, 106, 107)?
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire('C:/Proyectos/CERVEMANT/apps/client/')('playwright');
const CLAVE = readFileSync('clave.txt', 'utf8').trim();
const WEB = 'http://localhost:3003';
const b = await chromium.launch({ channel: 'msedge', headless: true });
const entrar = async (email, w = 1440, h = 900) => {
  const p = await (await b.newContext({ viewport: { width: w, height: h } })).newPage();
  await p.goto(WEB + '/login'); await p.fill('input[type="email"]', email); await p.fill('input[type="password"]', CLAVE); await p.keyboard.press('Enter');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60000 }); return p;
};
const R = {};
const ad = await entrar('admin.qahu46b@qa-hu46.example.com');
await ad.goto(WEB + '/organizaciones', { waitUntil: 'networkidle' }); await ad.waitForTimeout(1500);
R['OBS-105 administrador en /organizaciones'] = { url: new URL(ad.url()).pathname, aviso: ((await ad.locator('body').innerText()).match(/Acceso denegado[^.]*\.?[^.]*/) ?? ['(sin aviso)'])[0].replace(/\s+/g, ' ').slice(0, 120) };
await ad.screenshot({ path: 'capturas/EV-SS44-OBS105_administrador.png' });
const m = await entrar('owner@sigma.pe', 390, 844);
await m.goto(WEB + '/organizaciones', { waitUntil: 'networkidle' }); await m.waitForTimeout(2500);
R['OBS-106 desborde horizontal a 390 px'] = await m.evaluate(() => `${document.documentElement.scrollWidth - window.innerWidth} px`);
await m.screenshot({ path: 'capturas/EV-SS44-OBS106_movil.png', fullPage: true });
const o = await entrar('owner@sigma.pe');
await o.goto(WEB + '/organizaciones', { waitUntil: 'networkidle' }); await o.waitForTimeout(1500);
const t = await o.locator('body').innerText();
R['OBS-107 etiquetas de planes visibles'] = [...new Set(t.match(/\b(B[aá]sico|Est[aá]ndar|Profesional)\b/g) ?? [])];
writeFileSync('obs_ui.json', JSON.stringify(R, null, 1)); console.log(JSON.stringify(R, null, 1));
await b.close();
