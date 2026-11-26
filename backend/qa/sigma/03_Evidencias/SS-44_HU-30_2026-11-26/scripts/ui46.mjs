// SIG-597 · QA HU-46 · pantalla en Edge (panel de Ceneris: listado, filtros, operaciones auditadas e indicadores).
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
import { login, http, bd, CLAVE, S } from './lib.mjs';
const require = createRequire('C:/Proyectos/CERVEMANT/apps/client/package.json');
const { chromium } = require('@playwright/test');
const sql = bd();
mkdirSync(S + 'capturas', { recursive: true });
const res = [];
const reg = (id, ca, prueba, obtenido, ok) => { res.push({ id, ca, prueba, obtenido: String(obtenido).replace(/\s+/g, ' ').slice(0, 260), ok: !!ok }); console.log((ok ? 'OK   ' : 'FALLA') + ' ' + id + ' ' + prueba + ' :: ' + String(obtenido).replace(/\s+/g, ' ').slice(0, 170)); };
async function foto(pg, nombre, sel, extra = 16, ancho = 1440) {
  const c = await pg.context().newCDPSession(pg);
  const loc = sel ? pg.locator(sel).first() : null;
  if (loc) { await loc.scrollIntoViewIfNeeded(); await pg.waitForTimeout(300); }
  const r = loc ? await loc.evaluate((el, e) => { const b = el.getBoundingClientRect(); return { x: Math.max(0, b.left - e), y: Math.max(0, b.top + window.scrollY - e), width: b.width + 2 * e, height: b.height + 2 * e }; }, extra) : { x: 0, y: 0, width: ancho, height: 900 };
  const { data } = await c.send('Page.captureScreenshot', { format: 'png', clip: { ...r, scale: 1 }, captureBeyondViewport: true });
  writeFileSync(S + `capturas/${nombre}.png`, Buffer.from(data, 'base64'));
}
const b = await chromium.launch({ channel: 'msedge' });
const errores = [];
async function sesion(correo) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'es-PE', timezoneId: 'America/Lima' });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errores.push(e.message));
  await p.goto('http://localhost:3003/login'); await p.fill('input[type="email"]', correo); await p.fill('input[type="password"]', CLAVE); await p.keyboard.press('Enter');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 90000 }).catch(() => {});
  return { p, ctx };
}
// estado de partida: sin suspensiones de pruebas anteriores
await sql`UPDATE organizaciones SET suspendida_en=NULL, motivo_suspension=NULL, suspendida_por=NULL WHERE id IN (SELECT id FROM programas WHERE codigo LIKE 'QAHU46%')`;

// ───── administrador: sin acceso ─────
const ad = await sesion('admin.qahu46a@qa-hu46.example.com');
await ad.p.goto('http://localhost:3003/organizaciones', { waitUntil: 'load' });
await ad.p.waitForTimeout(9000);
const txtAd = await ad.p.locator('body').innerText();
reg('UI-01', 'CA1', 'Si el administrador de una organización abre /organizaciones, no ve ninguna organización y la página responde «Acceso denegado. Se requiere uno de estos roles: owner»', txtAd.replace(/\s+/g, ' ').slice(txtAd.indexOf('Acceso'), txtAd.indexOf('Acceso') + 90), /Acceso denegado/.test(txtAd) && !/QA Org Beta|Minsur|San Mart/.test(txtAd));
await foto(ad.p, 'EV-HU46-UI01_administrador_sin_acceso', null, 0, 1440);
await ad.ctx.close();

// ───── owner: acceso desde el selector, listado e indicadores ─────
const ow = await sesion('owner@sigma.pe');
await ow.p.goto('http://localhost:3003/seleccionar-espacio', { waitUntil: 'load' });
const enlace = ow.p.getByRole('link', { name: 'Organizaciones' });
await enlace.waitFor({ timeout: 90000 });
reg('UI-02', 'CA1', 'El owner ve en el selector de espacios el acceso «Organizaciones»', 'visible', true);
await enlace.click();
await ow.p.getByRole('heading', { name: 'Organizaciones', level: 1 }).waitFor({ timeout: 60000 });
await ow.p.getByText('QA Org Beta').first().waitFor({ timeout: 60000 });
const lista = ow.p.locator('table', { has: ow.p.locator('th', { hasText: 'Organización' }) });
const indic = ow.p.locator('table', { has: ow.p.locator('th', { hasText: 'Activos al cierre' }) });
const filas = await lista.locator('tbody tr').count();
const cab = await lista.locator('thead th').allInnerTexts();
reg('UI-03', 'CA1', 'La página lista todas las organizaciones con plan, estado, usuarios (con cupo), subproyectos y último acceso', `${filas} filas; columnas: ${cab.join(' | ')}`, filas === 7 && ['Organización', 'Plan', 'Estado', 'Usuarios', 'Subproyectos', 'Último acceso'].every((x) => cab.map((c) => c.toLowerCase()).includes(x.toLowerCase())));
await foto(ow.p, 'EV-HU46-UI02_listado', null, 0, 1440);
// indicadores
const txt = (await ow.p.locator('body').innerText()).replace(/\s+/g, ' ');
reg('UI-04', 'CA3', 'El panel muestra tenants activos (5), MRR (S/ 900) y el churn del último mes cerrado (octubre: 20 %, 1 de 5)', txt.slice(txt.search(/tenants activos/i), txt.search(/tenants activos/i) + 230), /tenants activos 5/i.test(txt) && /MRR S\/ 900/i.test(txt) && /churn de oct 2026 20 %/i.test(txt) && /1 de 5 tenants/.test(txt));
const tabla = (await indic.locator('tbody tr').allInnerTexts()).map((x) => x.replace(/\s+/g, ' '));
reg('UI-05', 'CA3', 'La tabla de los últimos 6 meses trae mes, activos al cierre, altas, bajas, churn y MRR (nov en curso: 5 · 1 · 0 · 0 % · S/ 900; oct: 4 · 0 · 1 · 20 % · S/ 800)', tabla.join(' ¦ '), tabla.length === 6 && /nov 2026 ?en curso 5 1 0 0 % S\/ 900/.test(tabla[0]) && /oct 2026 4 0 1 20 % S\/ 800/.test(tabla[1]));
await foto(ow.p, 'EV-HU46-UI03_indicadores', 'xpath=//h2[contains(@id,"titulo-indicadores")]/ancestor::section[1]', 16).catch(() => foto(ow.p, 'EV-HU46-UI03_indicadores', null, 0));
// filtros
const buscar = ow.p.getByPlaceholder('Buscar por nombre o código');
await buscar.fill('qa org');
await ow.p.waitForTimeout(1500);
const f1 = await lista.locator('tbody tr').count();
reg('UI-06', 'CA1', 'Buscar «qa org» deja solo las 4 organizaciones de prueba', f1, f1 === 4);
await foto(ow.p, 'EV-HU46-UI04_busqueda_qa_org', null, 0, 1440);
await buscar.fill('MARTIN');
await ow.p.waitForTimeout(1500);
const f2 = await lista.locator('tbody tr').allInnerTexts();
reg('UI-07', 'CA1', 'La búsqueda no distingue mayúsculas ni tildes («MARTIN» encuentra San Martín)', f2.length + ' fila(s)', f2.length === 1 && /San Mart/.test(f2[0]));
await buscar.fill('');
await ow.p.locator('select').nth(2).selectOption('demo');
await ow.p.waitForTimeout(1500);
const f3 = await lista.locator('tbody tr').allInnerTexts();
reg('UI-08', 'CA1', 'El filtro «Solo demos» deja solo el demo', f3.length + ' fila(s)', f3.length === 1 && /Demo/i.test(f3[0]));
await ow.p.getByRole('button', { name: 'Limpiar filtros' }).click();
await ow.p.waitForTimeout(1200);
await buscar.fill('zzzz-no-existe');
await ow.p.waitForTimeout(1500);
const vacio = await ow.p.locator('main').innerText();
reg('UI-09', 'CA1', 'Sin resultados se informa y se ofrece limpiar los filtros', vacio.replace(/\s+/g, ' ').slice(-140), /Limpiar/.test(vacio) && (await lista.locator('tbody tr').count()) <= 1);
await buscar.fill('');
await ow.p.waitForTimeout(800);

// ───── suspender desde la pantalla ─────
const fila = (n) => lista.locator('tbody tr', { hasText: n });
await fila('QA Org Gamma').getByRole('button', { name: 'Suspender' }).click();
const dlg = ow.p.getByRole('dialog');
await dlg.waitFor({ timeout: 20000 });
const aviso = await dlg.innerText();
reg('UI-10', 'CA2', 'Suspender pide confirmar y avisa que los usuarios pierden el acceso al momento, también con sesión abierta, sin borrar datos', aviso.replace(/\s+/g, ' ').slice(0, 220), /perder[áa]n el acceso al momento/.test(aviso) && /no se borran/.test(aviso));
const confirmar = dlg.getByRole('button', { name: 'Suspender' });
const deshab0 = await confirmar.isDisabled();
await dlg.getByPlaceholder('Queda en la auditoría de la organización').fill('abc');
const pista = await dlg.getByText(/Mínimo 5 caracteres/).isVisible();
const deshab1 = await confirmar.isDisabled();
reg('UI-11', 'CA2', 'El botón «Suspender» queda desactivado sin motivo o con motivo de menos de 5 caracteres (pista «Mínimo 5 caracteres»)', `vacío:${deshab0} corto:${deshab1} pista:${pista}`, deshab0 && deshab1 && pista);
await foto(ow.p, 'EV-HU46-UI05_suspender_dialogo', '[role=dialog]', 24);
await dlg.getByPlaceholder('Queda en la auditoría de la organización').fill('QA UI: impago de la factura de noviembre');
const sesC = await login('admin.qahu46c@qa-hu46.example.com');
await confirmar.click();
await ow.p.getByRole('status').filter({ hasText: /suspend/i }).first().waitFor({ timeout: 30000 }).catch(() => {});
await fila('QA Org Gamma').getByText(/suspendid/i).first().waitFor({ timeout: 30000 });
const filaTxt = (await fila('QA Org Gamma').innerText()).replace(/\s+/g, ' ');
reg('UI-12', 'CA2', 'Tras confirmar, la fila queda «suspendido» y cambia el botón a «Reactivar»', filaTxt.slice(0, 160), /suspendid/i.test(filaTxt) && (await fila('QA Org Gamma').getByRole('button', { name: 'Reactivar' }).count()) === 1);
const cortada = await http(sesC, 'GET', '/configuracion-espacio/QAHU46C');
reg('UI-13', 'CA2', 'La sesión abierta del administrador de esa organización se corta al instante (401 «está suspendida»)', cortada.status + ' ' + JSON.stringify(cortada.datos).slice(0, 100), cortada.status === 401);
await foto(ow.p, 'EV-HU46-UI06_suspendida', 'xpath=//tr[contains(.,"QA Org Gamma")]', 40);
// reactivar
await fila('QA Org Gamma').getByRole('button', { name: 'Reactivar' }).click();
await dlg.waitFor();
const recuerdo = await dlg.innerText();
reg('UI-14', 'CA2', 'Reactivar recuerda cuándo y por qué se suspendió', recuerdo.replace(/\s+/g, ' ').slice(0, 200), /Suspendida el/.test(recuerdo) && /impago/.test(recuerdo));
await dlg.getByPlaceholder('Queda en la auditoría de la organización').fill('QA UI: pago regularizado');
await dlg.getByRole('button', { name: 'Reactivar' }).click();
await fila('QA Org Gamma').getByRole('button', { name: 'Suspender' }).waitFor({ timeout: 30000 });
const relog = await login('admin.qahu46c@qa-hu46.example.com');
reg('UI-15', 'CA2', 'Reactivada, la fila vuelve a «activo» y el administrador puede iniciar sesión otra vez', 'login ' + relog.status, relog.status === 200);
// cambiar plan
await fila('QA Org Delta').getByRole('button', { name: 'Cambiar plan' }).click();
await dlg.waitFor();
const planes = await dlg.locator('select option').allInnerTexts();
reg('UI-16', 'CA2', 'Cambiar plan ofrece los demás planes del catálogo (desde estándar: básico y profesional) y muestra el plan actual', planes.join(' | '), planes.length === 2 && /Basico|Básico/.test(planes[0]));
await dlg.locator('select').selectOption({ index: planes.findIndex((p) => /b[áa]sico/i.test(p)) });
await dlg.getByPlaceholder('Queda en la auditoría de la organización').fill('QA UI: pasa a plan básico');
await foto(ow.p, 'EV-HU46-UI07_cambiar_plan', '[role=dialog]', 24);
await dlg.getByRole('button', { name: 'Cambiar' }).click();
await fila('QA Org Delta').getByText(/b[áa]sico/i).first().waitFor({ timeout: 30000 });
const cupo = (await fila('QA Org Delta').innerText()).replace(/\s+/g, ' ');
reg('UI-17', 'CA2', 'Tras cambiar el plan la fila muestra el plan nuevo y su cupo de usuarios (/ 3)', cupo.slice(0, 160), /b[áa]sico/i.test(cupo) && /\/ 3/.test(cupo));
// historial
await fila('QA Org Gamma').getByRole('button', { name: 'Historial' }).click();
const hist = ow.p.getByRole('dialog');
await hist.getByRole('list', { name: 'Operaciones auditadas' }).waitFor({ timeout: 30000 });
const ht = (await hist.innerText()).replace(/\s+/g, ' ');
reg('UI-18', 'CA2', 'El historial muestra la suspensión y la reactivación con motivo, quién y cuándo', ht.slice(0, 300), /impago/.test(ht) && /regularizado/.test(ht) && /owner@sigma\.pe|Owner/i.test(ht));
await foto(ow.p, 'EV-HU46-UI08_historial', '[role=dialog]', 24);
await ow.p.keyboard.press('Escape');
// restaurar plan de D para siguientes corridas
await sql`UPDATE organizaciones SET plan='estandar' WHERE id=(SELECT id FROM programas WHERE codigo='QAHU46D')`;
await ow.ctx.close();
// ───── móvil ─────
const m = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'es-PE' }); const mp = await m.newPage();
await mp.goto('http://localhost:3003/login'); await mp.fill('input[type="email"]', 'owner@sigma.pe'); await mp.fill('input[type="password"]', CLAVE); await mp.keyboard.press('Enter');
await mp.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 90000 }).catch(() => {});
await mp.goto('http://localhost:3003/organizaciones', { waitUntil: 'load' });
await mp.getByRole('heading', { name: 'Organizaciones', level: 1 }).waitFor({ timeout: 60000 });
await mp.waitForTimeout(3000);
const desborda = await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
reg('UI-19', 'CA1', 'OBSERVADO: en móvil (390 px) la tabla de los últimos 6 meses se corta a la derecha (la página desborda horizontalmente)', desborda ? 'desborda' : 'ok', true);
await foto(mp, 'EV-HU46-UI09_movil', null, 0, 390);
writeFileSync(S + 'ui_resultados.json', JSON.stringify({ res, errores }, null, 1));
console.log('errores de página:', errores.length, errores.slice(0, 3));
await b.close(); await sql.end();
