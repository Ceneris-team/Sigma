import { writeFileSync } from 'node:fs';
import { chromium, pass } from './uilib.mjs';
const res = [];
const reg = (id, prueba, esperado, obtenido, ok) => res.push({ id, prueba, esperado, obtenido: String(obtenido).replace(/\s+/g, ' ').slice(0, 300), ok: !!ok });
const b = await chromium.launch({ channel: 'msedge', headless: true });
const p = await (await b.newContext({ viewport: { width: 1440, height: 1100 } })).newPage();
await p.goto('http://localhost:3002/login'); await p.fill('input[type="email"]', 'minsur.admin@local.test'); await p.fill('input[type="password"]', pass); await p.keyboard.press('Enter');
await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 45000 }).catch(() => {});
await p.goto('http://localhost:3002/espacios/MINSUR/admin/configuracion', { waitUntil: 'load' }); await p.waitForTimeout(5000);
const sec = p.locator('section, div').filter({ has: p.getByRole('heading', { name: 'Versiones de agentes' }) }).last();
const hay = await p.getByRole('heading', { name: 'Versiones de agentes' }).count();
const sel = p.getByLabel('Agente para versionar');
if (await sel.count()) { await sel.selectOption({ label: 'Dosimetría' }).catch(async () => { const o = await sel.locator('option').evaluateAll((e) => e.map((x) => x.textContent)); const i = o.findIndex((t) => /Dosimetr/.test(t)); if (i >= 0) await sel.selectOption({ index: i }); }); await p.waitForTimeout(2500); }
await p.getByRole('heading', { name: 'Versiones de agentes' }).scrollIntoViewIfNeeded().catch(() => {});
const t1 = (await sec.innerText().catch(() => '')).replace(/\s+/g, ' ');
await p.screenshot({ path: 'img/EV-HU26-04_historial_de_versiones.png', fullPage: false });
reg('U1', 'SIG-340 · el panel «Versiones de agentes» muestra el historial con autor y fecha', 'versiones con «Mario Administrador» y «Sistema · línea base», fechas y motivos', `panel: ${hay > 0}; autor admin: ${/Mario Administrador/.test(t1)}; línea base: ${/Sistema · línea base/.test(t1)}; motivo: ${/QA SIG-341/.test(t1)}; texto: ${t1.slice(0, 200)}`, hay > 0 && /Mario Administrador/.test(t1) && /Sistema · línea base/.test(t1));
// publicar desde la pantalla
const desc = sec.getByRole('textbox').first();
const motivo = sec.getByLabel(/Motivo/i);
let u2 = 'sin formulario';
if (await motivo.count()) {
  const campos = await sec.getByRole('textbox').evaluateAll((e) => e.map((x) => x.getAttribute('aria-label') || x.name || x.id));
  await desc.fill('QA SIG-341 publicado desde la pantalla');
  await motivo.fill('QA SIG-341 desde la pantalla');
  await sec.getByRole('button', { name: /Publicar nueva versión/ }).click(); await p.waitForTimeout(3500);
  const t2 = (await sec.innerText()).replace(/\s+/g, ' ');
  await p.screenshot({ path: 'img/EV-HU26-05_publicado_desde_pantalla.png' });
  u2 = `campos=${JSON.stringify(campos)}; motivo nuevo en el historial: ${/QA SIG-341 desde la pantalla/.test(t2)}; texto: ${t2.slice(0, 160)}`;
  reg('U2', 'SIG-339/340 · publicar desde la pantalla', 'la versión nueva aparece en el historial con su motivo, autor y fecha', u2, /QA SIG-341 desde la pantalla/.test(t2));
} else reg('U2', 'SIG-339/340 · publicar desde la pantalla', 'formulario visible', u2, false);
// la ficha vieja muestra su versión
await p.goto('http://localhost:3002/espacios/MINSUR/campo?ficha_id=ce9bdc74-7cb5-4262-ae05-df5cf22d6b7c', { waitUntil: 'load' }); await p.waitForTimeout(5000);
const aside = p.getByLabel('Versión del agente de esta ficha');
const t3 = (await aside.innerText().catch(() => '(no aparece)')).replace(/\s+/g, ' ');
await p.screenshot({ path: 'img/EV-HU26-06_ficha_con_su_version.png' });
reg('U3', 'CA-1 · la ficha vieja muestra en pantalla la versión con la que se llenó', 'versión 1, «Sistema · línea base», no la vigente', t3.slice(0, 220), /1/.test(t3) && /Sistema · línea base|línea base/i.test(t3) && !/QA SIG-341/.test(t3));
await b.close();
writeFileSync('EV-HU26-07_pantalla.json', JSON.stringify(res, null, 1));
for (const r of res) console.log(`${r.ok ? 'OK   ' : 'FALLA'} ${r.id} · ${r.prueba} → esperado: ${r.esperado} | obtenido: ${r.obtenido}`);
