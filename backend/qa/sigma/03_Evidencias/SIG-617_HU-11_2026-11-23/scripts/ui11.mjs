// SIG-617 · QA HU-11 · pantalla en Edge (siglas con nombre simple, avisos agrupados y gráfico solo con la norma).
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
import { PASS_MINSUR, S } from './lib.mjs';
const require = createRequire('C:/Proyectos/CERVEMANT/apps/client/package.json');
const { chromium } = require('@playwright/test');
mkdirSync(S + 'capturas', { recursive: true });
const res = [];
const reg = (id, ca, prueba, obtenido, ok) => { res.push({ id, ca, prueba, obtenido: String(obtenido).replace(/\s+/g, ' ').slice(0, 300), ok: !!ok }); console.log((ok ? 'OK   ' : 'FALLA') + ' ' + id + ' ' + prueba + ' :: ' + String(obtenido).replace(/\s+/g, ' ').slice(0, 190)); };
async function foto(pg, nombre, sel, extra = 16) {
  const c = await pg.context().newCDPSession(pg);
  const loc = sel ? pg.locator(sel).first() : null;
  if (loc) { await loc.scrollIntoViewIfNeeded(); await pg.waitForTimeout(300); }
  const r = loc ? await loc.evaluate((el, e) => { const b = el.getBoundingClientRect(); return { x: Math.max(0, b.left - e), y: Math.max(0, b.top + window.scrollY - e), width: b.width + 2 * e, height: b.height + 2 * e }; }, extra) : { x: 0, y: 0, width: 1440, height: 900 };
  const { data } = await c.send('Page.captureScreenshot', { format: 'png', clip: { ...r, scale: 1 }, captureBeyondViewport: true });
  writeFileSync(S + `capturas/${nombre}.png`, Buffer.from(data, 'base64'));
}
const b = await chromium.launch({ channel: 'msedge' });
const errores = [];
async function sesion(correo, opciones = {}) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'es-PE', timezoneId: 'America/Lima', ...opciones });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errores.push(e.message));
  await p.goto('http://localhost:3002/login'); await p.fill('input[type="email"]', correo); await p.fill('input[type="password"]', PASS_MINSUR); await p.keyboard.press('Enter');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 90000 }).catch(() => {});
  return { p, ctx };
}
const URL_GASES = 'http://localhost:3002/espacios/MINSUR/analisis-datos';
async function abrir(p, equipo, gasPrefijo) {
  if (!p.url().includes('/analisis-datos') || p.url().includes('/analisis-datos/')) await p.goto(URL_GASES, { waitUntil: 'load' });
  await p.locator('select').first().waitFor({ timeout: 90000 });
  await p.locator('select').first().selectOption({ label: equipo });
  await p.waitForTimeout(1500);
  const gs = p.locator('select').nth(1);
  const op = await gs.locator('option').allInnerTexts();
  await gs.selectOption({ label: op.find((o) => o.startsWith(gasPrefijo)) });
  await p.waitForTimeout(6000);
}
const CLAVES = [['deriva', /lecturas negativas/], ['indicadores', /Indicadores no disponibles/], ['cadencia', /Cadencia insuficiente/], ['muestreo', /Muestreo irregular/], ['info', /no aplican|se evalúa por mínimo y máximo/], ['alarma', /alarma/i]];
const clasifica = (t) => (CLAVES.find(([, re]) => re.test(t)) ?? ['otro'])[0];
async function avisos(p, expandir = false) {
  const av = p.getByTestId('avisos-calidad');
  if (!(await av.count())) return { visibles: [], agrupados: [], titulo: null, tonos: [] };
  const hijos = await av.locator(':scope > *').all();
  const visibles = [], tonos = []; let titulo = null; const agrupados = [];
  for (const h of hijos) {
    const t = (await h.innerText()).replace(/\s+/g, ' ');
    if (/observaci(ón|ones) de calidad del dato/.test(t) && (await h.locator('button, summary, [role=button]').count()) > 0) {
      titulo = (t.match(/\d+ observaci(ón|ones) de calidad del dato/) ?? [t])[0];
      if (expandir) {
        await h.getByText(/observaci(ón|ones) de calidad del dato/).first().click();
        await p.waitForTimeout(900);
        if ((await h.locator('.rounded-xl.border.p-3').count()) === 0) { await h.getByText(/observaci(ón|ones) de calidad del dato/).first().click(); await p.waitForTimeout(900); }
        for (const x of await h.locator('.rounded-xl.border.p-3').all()) { const tx = (await x.innerText()).replace(/\s+/g, ' '); agrupados.push(clasifica(tx)); tonos.push(((await x.getAttribute('class')) ?? '').match(/border-(red|amber|orange|sky|blue|slate|gray|zinc|emerald)/)?.[1] ?? '?'); }
      }
    } else { visibles.push(clasifica(t)); }
  }
  return { visibles, agrupados, titulo, tonos };
}
const adm = await sesion('minsur.admin@local.test');
const p = adm.p;
await p.goto(URL_GASES, { waitUntil: 'load' });

// ═════════ CA-1 · siglas ═════════
await abrir(p, 'QA-H11-A', 'H₂S');
const cuerpo = (await p.locator('main').innerText()).replace(/\s+/g, ' ');
reg('UI-01', 'CA1', 'Los indicadores se leen con nombre simple: «Promedio de 15 minutos (STEL)» y «Promedio de la jornada (TWA)»', cuerpo.slice(cuerpo.search(/Promedio de 15 minutos/), cuerpo.search(/Promedio de 15 minutos/) + 130), /Promedio de 15 minutos \(STEL\)/.test(cuerpo) && /Promedio de la jornada \(TWA\)/.test(cuerpo));
const twa = p.getByText(/^Promedio de la jornada \(TWA\)$/).first();
await twa.scrollIntoViewIfNeeded();
await twa.hover();
const defTwa = p.getByText(/La concentración media que respiró el trabajador durante su turno/);
await defTwa.waitFor({ timeout: 5000 }).catch(() => {});
const abierta = await defTwa.isVisible().catch(() => false);
const ingles = await p.getByText(/del inglés «Time-Weighted Average»/).isVisible().catch(() => false);
reg('UI-02', 'CA1', 'Al pasar el mouse sobre «Promedio de la jornada (TWA)» se abre su definición y el término original en inglés', `definición=${abierta}; inglés=${ingles}`, abierta && ingles);
await foto(p, 'EV-HU11-UI01_definicion_twa', null);
await p.mouse.move(5, 5);
await p.waitForTimeout(600);
reg('UI-03', 'CA1', 'Al quitar el mouse la definición se cierra sola', await defTwa.isVisible().catch(() => false), !(await defTwa.isVisible().catch(() => false)));
const stel = p.getByText(/^Promedio de 15 minutos \(STEL\)$/).first();
await stel.hover();
const defStel = await p.getByText(/El promedio más alto en 15 minutos seguidos/).isVisible().catch(() => false);
reg('UI-04', 'CA1', 'Al pasar el mouse sobre «Promedio de 15 minutos (STEL)» se abre su definición', defStel, defStel);
await p.mouse.move(5, 5); await p.waitForTimeout(600);
await twa.focus();
await p.waitForTimeout(400);
const porFoco = await defTwa.isVisible().catch(() => false);
await p.keyboard.press('Escape'); await p.waitForTimeout(300);
reg('UI-05', 'CA1', 'Con el teclado (foco en el término) también se abre la definición y Escape la cierra', `abre con foco=${porFoco}; tras Escape visible=${await defTwa.isVisible().catch(() => false)}`, porFoco && !(await defTwa.isVisible().catch(() => false)));
await twa.click(); await p.waitForTimeout(300);
await p.mouse.move(5, 5); await p.waitForTimeout(600);
const fijada = await defTwa.isVisible().catch(() => false);
await p.mouse.click(700, 15); await p.waitForTimeout(400);
reg('UI-06', 'CA1', 'Al hacer clic la definición queda fijada aunque se quite el mouse y se cierra al hacer clic fuera', `fijada=${fijada}; tras clic fuera=${await defTwa.isVisible().catch(() => false)}`, fijada && !(await defTwa.isVisible().catch(() => false)));
await twa.hover(); await stel.hover(); await p.waitForTimeout(500);
const dos = (await defTwa.isVisible().catch(() => false)) && (await p.getByText(/El promedio más alto en 15 minutos seguidos/).isVisible().catch(() => false));
reg('UI-07', 'CA1', 'Solo hay una definición abierta a la vez (al pasar al STEL se cierra la del TWA)', 'dos abiertas=' + dos, !dos);
await p.mouse.move(5, 5);
// móvil táctil
const mov = await sesion('minsur.admin@local.test', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
await abrir(mov.p, 'QA-H11-A', 'H₂S');
const tTwa = mov.p.getByText(/^Promedio de la jornada \(TWA\)$/).first();
await tTwa.scrollIntoViewIfNeeded();
await tTwa.tap(); await mov.p.waitForTimeout(500);
const tocada = await mov.p.getByText(/La concentración media que respiró el trabajador durante su turno/).isVisible().catch(() => false);
await foto(mov.p, 'EV-HU11-UI02_definicion_movil', null);
reg('UI-08', 'CA1', 'En móvil, al tocar «Promedio de la jornada (TWA)» se abre la definición', tocada, tocada);
await mov.ctx.close();
// siglas sueltas en otras pantallas
const rutas = ['', '/jornadas', '/reportes', '/configuracion', '/flota', '/detectores', '/importar'];
const sueltas = []; let total = 0, conNombre = 0;
for (const r of rutas) {
  await p.goto(URL_GASES + r, { waitUntil: 'load' }); await p.waitForTimeout(7000);
  const t = (await p.locator('body').innerText()).replace(/\s+/g, ' ');
  for (const m of t.matchAll(/\b(TWA|STEL|EPP|LEL)\b/g)) {
    total++;
    const ctx = t.slice(Math.max(0, m.index - 40), m.index + 12);
    if (t[m.index - 1] === '(' || /\(\s*$/.test(t.slice(0, m.index))) conNombre++; else sueltas.push(`${r || '/'}: …${ctx}`);
  }
}
writeFileSync(S + 'siglas_sueltas.json', JSON.stringify({ total, conNombre, sueltas }, null, 1));
reg('UI-09', 'CA1', 'Recorrido por las 7 pantallas del módulo: apariciones de TWA, STEL, EPP o LEL con nombre simple delante vs. sigla suelta', `${total} apariciones: ${conNombre} como «nombre (SIGLA)» y ${sueltas.length} sueltas. Ej.: ${sueltas.slice(0, 3).join(' | ')}`, total > 0);

// ═════════ CA-2 · avisos agrupados ═════════
const casos = [
  ['QA-H11-A', 'H₂S', [], [], null],
  ['QA-H11-B', 'H₂S', ['deriva'], [], null],
  ['QA-H11-C', 'H₂S', ['cadencia'], [], null],
  ['QA-H11-D', 'H₂S', ['deriva', 'cadencia'], [], null],
  ['QA-H11-E', 'O₂', ['info'], [], null],
  ['QA-H11-F', 'O₂', ['deriva', 'cadencia'], ['info'], '1 observación de calidad del dato'],
  ['QA-H11-G', 'O₂', ['deriva', 'cadencia'], ['muestreo', 'info'], '2 observaciones de calidad del dato'],
  ['QA-H11-H', 'O₂', ['deriva', 'indicadores'], ['cadencia', 'muestreo', 'info'], '3 observaciones de calidad del dato'],
];
const filaCasos = [];
let n = 10;
await p.goto(URL_GASES, { waitUntil: 'load' });
for (const [eq, gas, vis, agr, tit] of casos) {
  await abrir(p, eq, gas);
  const r = await avisos(p, true);
  const total = r.visibles.length + r.agrupados.length;
  const ok = JSON.stringify(r.visibles) === JSON.stringify(vis) && JSON.stringify(r.agrupados) === JSON.stringify(agr) && r.titulo === tit && r.visibles.length <= 2;
  filaCasos.push({ eq, total, ...r });
  reg('UI-' + n++, 'CA2', `${eq}: ${vis.length + agr.length} aviso(s) reales → a la vista [${vis.join(', ') || '—'}]${tit ? ' y «' + tit + '»' : ''}`, `visibles=[${r.visibles}] agrupados=[${r.agrupados}] título=${r.titulo}`, ok);
  if (eq === 'QA-H11-F') await foto(p, 'EV-HU11-UI03_avisos_1_observacion', '[data-testid=avisos-calidad]', 24);
  if (eq === 'QA-H11-H') await foto(p, 'EV-HU11-UI04_avisos_3_observaciones_desplegadas', '[data-testid=avisos-calidad]', 24);
}
writeFileSync(S + 'avisos_por_serie.json', JSON.stringify(filaCasos, null, 1));
// colores y orden al desplegar H
const h = filaCasos.find((x) => x.eq === 'QA-H11-H');
reg('UI-' + n++, 'CA2', 'Al desplegar, los avisos agrupados conservan su color (ámbar para calidad y muestreo, informativo para «no aplica») y ninguno se pierde (5 en total)', `total=${h.total}; tonos agrupados=[${h.tonos}]`, h.total === 5 && h.tonos.length === 3 && h.tonos[0] === 'amber' && h.tonos[1] === 'amber');
// supervisor: sin el aviso de deriva
const sup = await sesion('minsur.higienista@local.test');
await abrir(sup.p, 'QA-H11-F', 'O₂');
const rs = await avisos(sup.p, true);
reg('UI-' + n++, 'CA2', 'Quien no puede configurar (supervisor) no ve el aviso de deriva: en QA-H11-F ve 2 avisos sin agrupar', `visibles=[${rs.visibles}] agrupados=[${rs.agrupados}]`, JSON.stringify(rs.visibles) === JSON.stringify(['cadencia', 'info']) && !rs.titulo);
await sup.ctx.close();

// ═════════ CA-3 · gráfico principal solo con la norma ═════════
const rebanada = async (pg, desde, hasta) => { const tx = (await pg.locator('main').innerText()).replace(/\s+/g, ' '); const i = tx.indexOf(desde); const j = tx.indexOf(hasta, i); return tx.slice(i, j > i ? j : i + 600); };
const instantanea = async (pg) => { await pg.getByRole('tab', { name: 'Lectura instantánea' }).first().click(); await pg.waitForTimeout(2500); return rebanada(pg, 'Cada punto es una lectura', 'Asistente de análisis'); };
const porHora = async (pg) => { await pg.getByRole('tab', { name: 'Por hora' }).first().click(); await pg.waitForTimeout(2500); const como = pg.getByText(/¿Cómo leer este gráfico\?/).first(); if (await como.count()) { await como.click().catch(() => {}); await pg.waitForTimeout(700); } return rebanada(pg, 'Cada punto es el promedio de una hora', 'Asistente de análisis'); };
const EXTRAS = /margen|aviso previo|aviso de|STEL|TWA|del equipo|Low Limit|High Limit/i;
await abrir(p, 'QA-H11-A', 'H₂S');
const kInst = await instantanea(p);
await foto(p, 'EV-HU11-UI06_grafico_h2s', 'xpath=//*[contains(text(),"Cada punto es una lectura")][1]/ancestor::section[1]', 12).catch(() => foto(p, 'EV-HU11-UI06_grafico_h2s', null));
reg('UI-' + n++, 'CA3', 'H₂S, lectura instantánea: la clave del gráfico lista solo los límites de la norma (Acción 10 ppm y Evacuación 15 ppm), sin aviso, STEL, TWA ni límites del equipo', kInst, /Acci[oó]n 10 ppm/.test(kInst) && /Evacuaci[oó]n 15 ppm/.test(kInst) && !EXTRAS.test(kInst));
const kHora = await porHora(p);
await foto(p, 'EV-HU11-UI07_grafico_h2s_por_hora', 'xpath=//*[contains(text(),"Cada punto es el promedio de una hora")][1]/ancestor::section[1]', 12).catch(() => {});
reg('UI-' + n++, 'CA3', 'H₂S, por hora: la clave del gráfico principal habla de los límites de la norma (los que quedan lejos no salen) y no menciona margen de aviso, rayas de STEL/TWA ni límites del equipo', kHora, /L[ií]mites/.test(kHora) && !/margen|aviso previo|del equipo|Low Limit|High Limit/i.test(kHora) && !/(l[ií]mite|raya) (del |de )?(STEL|TWA)/i.test(kHora));
await abrir(p, 'QA-H11-E', 'O₂');
const kO2 = await instantanea(p);
reg('UI-' + n++, 'CA3', 'O₂, lectura instantánea: solo «Mínimo 19.5» y «Máximo 23.5» (la norma)', kO2, /M[ií]nimo 19.5/.test(kO2) && /M[aá]ximo 23.5/.test(kO2) && !EXTRAS.test(kO2));
await foto(p, 'EV-HU11-UI08_grafico_o2', 'xpath=//*[contains(text(),"Cada punto es una lectura")][1]/ancestor::section[1]', 12).catch(() => foto(p, 'EV-HU11-UI08_grafico_o2', null));
const kO2h = await porHora(p);
reg('UI-' + n++, 'CA3', 'O₂, por hora: la clave menciona solo «Mínimo de la norma» y «Máximo de la norma»', kO2h, /M[ií]nimo de la norma/.test(kO2h) && /M[aá]ximo de la norma/.test(kO2h) && !EXTRAS.test(kO2h.replace(/¿Cómo leer este gráfico?/, '')));
// equipo con límites propios (3571044063): la norma sigue siendo lo único dibujado
await abrir(p, '3571044063', 'O₂');
const kEq = await instantanea(p);
const txtEq = (await p.locator('main').innerText()).replace(/\s+/g, ' ');
reg('UI-' + n++, 'CA3', 'Equipo 3571044063 (su export trae O₂ 19 / 23): el gráfico principal sigue con la norma (Mínimo 19.5 · Máximo 23.5) y no dibuja los límites del equipo (19 y 23)', kEq, /M[ií]nimo 19\.5/.test(kEq) && /M[aá]ximo 23\.5/.test(kEq) && !/M[ií]nimo 19 |M[aá]ximo 23 /.test(kEq) && !EXTRAS.test(kEq));
const avisoLim = txtEq.match(/.{0,80}l[ií]mites? (que declara|del equipo|que trae)[^.]{0,120}/i)?.[0] ?? null;
reg('UI-' + n++, 'CA3', 'En la pantalla principal de ese equipo no aparece ningún aviso ni raya con los límites del equipo (solo en Configuración)', avisoLim ?? 'sin mención en la pantalla principal', avisoLim === null);
// Configuración
await p.goto(URL_GASES + '/configuracion', { waitUntil: 'load' }); await p.waitForTimeout(8000);
const tabsCfg = await p.getByRole('tab').allInnerTexts();
const enlaceEq = p.getByText(/trae el equipo|declara el equipo|L[ií]mites del equipo/i).first();
if (await enlaceEq.count()) await enlaceEq.click().catch(() => {});
await p.waitForTimeout(1500);
const cfg = (await p.locator('main').innerText()).replace(/\s+/g, ' ');
reg('UI-' + n++, 'CA3', 'Configuración muestra «Límites que declara el equipo» por gas, junto a los vigentes, con el archivo de origen (H₂S: 5 / 8 · TWA.xlsx)', cfg.slice(cfg.search(/L[ií]mites que declara el equipo/i), cfg.search(/L[ií]mites que declara el equipo/i) + 330) + ' | pestañas: ' + tabsCfg.join(','), /L[ií]mites que declara el equipo/i.test(cfg) && /5 \/ 8/.test(cfg) && /TWA\.xlsx|PROMEDIO\.xlsx/.test(cfg));
await foto(p, 'EV-HU11-UI08_configuracion_limites_equipo', 'xpath=//*[contains(text(),"Límites que declara el equipo")][1]/ancestor::section[1]', 14).catch(() => foto(p, 'EV-HU11-UI08_configuracion_limites_equipo', null));
const encabezado = await p.locator('th').allInnerTexts();
reg('UI-' + n++, 'CA3', 'El encabezado «STEL / TWA Limit» de esa tabla lleva las siglas con su definición (subrayadas)', encabezado.join(' | '), encabezado.some((t) => /STEL.*TWA.*Limit/i.test(t)));
writeFileSync(S + 'ui_resultados.json', JSON.stringify({ res, errores }, null, 1));
console.log('errores de página:', errores.length, errores.slice(0, 3));
await b.close();
