// HU-06 · navegación del módulo de gases (Edge, frontend real contra API y base con las 155 migraciones).
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
import { CLAVE, S } from './lib.mjs';
const require = createRequire('C:/Proyectos/CERVEMANT/apps/client/package.json');
const { chromium } = require('@playwright/test');
mkdirSync(S + 'capturas', { recursive: true });
const res = [];
const reg = (id, ca, prueba, obt, ok) => { res.push({ id, ca, prueba, obtenido: String(obt).replace(/\s+/g, ' ').slice(0, 320), ok: !!ok }); console.log((ok ? 'OK   ' : 'FALLA') + ' ' + id + ' ' + prueba.slice(0, 110) + ' :: ' + String(obt).replace(/\s+/g, ' ').slice(0, 230)); };
const paso = async (id, ca, prueba, fn) => { try { const [obt, ok] = await fn(); reg(id, ca, prueba, obt, ok); } catch (e) { reg(id, ca, prueba, 'ERROR DE LA PRUEBA: ' + String(e.message).split('\n')[0], false); } };
const BASE = 'http://localhost:3002/espacios/QAHU06/analisis-datos';
const b = await chromium.launch({ channel: 'msedge' });
const errs = [];
async function sesion(correo, ancho = 1440) {
  const ctx = await b.newContext({ viewport: { width: ancho, height: 1000 }, locale: 'es-PE', timezoneId: 'America/Lima', acceptDownloads: true });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:3002/login'); await p.fill('input[type="email"]', correo); await p.fill('input[type="password"]', CLAVE); await p.keyboard.press('Enter');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 90000 }).catch(() => {});
  return p;
}
const foto = (p, n, full = false) => p.screenshot({ path: S + `capturas/${n}.png`, fullPage: full });
const listo = async (p) => { await p.getByRole('heading', { name: 'Análisis de gases' }).waitFor({ timeout: 90000 }); await p.waitForTimeout(5000); };
const NAV = 'nav[aria-label="Pantallas del módulo de gases"]';
const p = await sesion('admin.qahu06@qa-hu06.example.com');

// ───────── CA-1 · una ruta por pantalla ─────────
const RUTAS = [['', 'Panel', 'Panel'], ['/importar', 'Importar', 'Importar'], ['/jornadas', 'Jornadas', 'Jornadas'], ['/reportes', 'Reportes', 'Reportes'], ['/configuracion', 'Configuración', 'Configuración'], ['/detectores', 'Detectores', 'Configuración'], ['/flota', 'Flota', 'Configuración']];
const matriz = [];
for (const [r, nombre, activa] of RUTAS) {
  await p.goto(BASE + r, { waitUntil: 'load' }); await listo(p);
  const tabs = await p.locator(NAV + ' a').allInnerTexts();
  const act = await p.locator(NAV + ' [aria-current="page"]').allInnerTexts();
  const ayuda = await p.getByRole('button', { name: 'Ayuda y glosario' }).count();
  matriz.push({ r, nombre, url: new URL(p.url()).pathname, tabs: tabs.join('|'), act: act.join(','), ayuda, ok: tabs.join('|') === 'Panel|Importar|Jornadas|Reportes|Configuración' && act.join(',') === activa && ayuda === 1 && new URL(p.url()).pathname.endsWith('/analisis-datos' + r) });
  if (['', '/importar', '/jornadas', '/reportes', '/configuracion'].includes(r)) await foto(p, 'EV-HU06-R' + (r.replace('/', '') || 'panel'));
}
reg('NAV-01', 'CA1', 'Cada una de las 7 pantallas (Panel, Importar, Jornadas, Reportes, Configuración, Detectores y Flota) tiene su propia ruta, muestra las 5 pestañas, marca la activa (Detectores y Flota cuelgan de Configuración) y trae el botón «Ayuda y glosario»', matriz.map((m) => `${m.nombre}→${m.act}${m.ok ? '' : ' ✗'}`).join('; '), matriz.every((m) => m.ok));
// layout: sin errores 500/404 al abrir cada ruta con otro rol
const sup = await sesion('sup.qahu06@qa-hu06.example.com'); const gab = await sesion('gab.qahu06@qa-hu06.example.com');
const rolRes = [];
for (const [nom, pg] of [['supervisor', sup], ['gabinete', gab]]) for (const [r] of RUTAS) { const resp = await pg.goto(BASE + r, { waitUntil: 'load' }); await pg.waitForTimeout(2500); rolRes.push(`${nom}${r || '/'}:${resp.status()}${/no encontrad|no disponible|sin acceso/i.test(await pg.locator('body').innerText()) ? '(sin acceso)' : ''}`); }
reg('NAV-02', 'CA1', 'Con otros roles (supervisor y gabinete) las rutas responden sin errores del servidor (200); se anota a cuáles se les muestra la pantalla', rolRes.join(' '), rolRes.every((x) => !/:5\d\d/.test(x)));
await p.goto(BASE + '?tab=registro&equipo=QA-HU06-A&gas=H2S', { waitUntil: 'load' }); await listo(p);
const u = new URL(p.url());
reg('NAV-03', 'CA1', 'Un enlace viejo con «?tab=registro» lleva a Jornadas conservando equipo y gas', `${u.pathname.replace(/^.*analisis-datos/, '/analisis-datos')}${u.search}`, u.pathname.endsWith('/jornadas') && u.searchParams.get('equipo') === 'QA-HU06-A' && u.searchParams.get('gas') === 'H2S' && !u.searchParams.has('tab'));
// filtros viajan en la URL y en los enlaces de las pestañas
await p.goto(BASE, { waitUntil: 'load' }); await listo(p);
const selGas = p.locator('select').nth(1);
const opts = await selGas.evaluate((e) => [...e.options].map((o) => ({ v: o.value, t: o.text })));
const h2s = opts.find((o) => /H₂S|H2S/.test(o.t)); await selGas.selectOption(h2s.v); await p.waitForTimeout(2500);
const hrefs = await p.locator(NAV + ' a').evaluateAll((l) => l.map((a) => a.getAttribute('href')));
reg('NAV-04', 'CA1', 'Los filtros (equipo, gas, rango) viajan por la URL y las pestañas los llevan en su enlace', `gas en la URL: ${new URL(p.url()).searchParams.get('gas')}; enlaces: ${hrefs.map((h) => h.replace(/^.*analisis-datos/, '')).join(' · ')}`, new URL(p.url()).searchParams.get('gas') === 'H2S' && hrefs.every((h) => /gas=H2S/.test(h)));
await p.locator(NAV + ' a', { hasText: 'Jornadas' }).click(); await p.waitForURL(/\/jornadas/); await listo(p);
const gasJ = await p.locator('select').nth(1).inputValue();
reg('NAV-05', 'CA1', 'Al pasar a Jornadas el gas elegido se conserva en el filtro', `gas en el filtro: ${gasJ}`, gasJ === h2s.v);
await p.reload({ waitUntil: 'load' }); await listo(p);
reg('NAV-06', 'CA1', 'Al recargar una pantalla con filtros en la URL se mantienen', `gas tras recargar: ${await p.locator('select').nth(1).inputValue()}`, (await p.locator('select').nth(1).inputValue()) === h2s.v);
await p.goto('http://localhost:3002/espacios/SM/analisis-datos', { waitUntil: 'load' }); await p.waitForTimeout(6000);
const tSM = (await p.locator('body').innerText()).replace(/\s+/g, ' ');
reg('NAV-07', 'CA1', 'Un espacio sin el módulo de gases no lo muestra (SM)', tSM.slice(0, 120), !/Importar archivos de detectores|Veredicto por jornada/i.test(tSM));

// ───────── CA-3 · ayuda y glosario en panel lateral ─────────
const ay = [];
for (const [r, nombre] of RUTAS) {
  await p.goto(BASE + r, { waitUntil: 'load' }); await listo(p);
  await p.getByRole('button', { name: 'Ayuda y glosario' }).click();
  const dlg = p.getByRole('dialog');
  await dlg.waitFor({ timeout: 8000 });
  const modal = await dlg.getAttribute('aria-modal');
  const tabs = await dlg.getByRole('tab').allInnerTexts();
  const enfoque = await p.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName);
  if (r === '' || r === '/importar') await foto(p, 'EV-HU06-AYUDA-' + (r.replace('/', '') || 'panel'));
  await p.keyboard.press('Escape'); await p.waitForTimeout(600);
  const cerro = (await p.getByRole('dialog').count()) === 0;
  ay.push({ nombre, ok: modal === 'true' && tabs.join('|').includes('Preguntas frecuentes') && tabs.join('|').includes('Glosario') && cerro, enfoque });
}
reg('AYU-01', 'CA3', '«Ayuda y glosario» abre un panel lateral (diálogo modal) con «Preguntas frecuentes» y «Glosario» en las 7 pantallas y se cierra con Escape', ay.map((a) => `${a.nombre}:${a.ok ? 'ok' : 'FALLA'}`).join(' '), ay.every((a) => a.ok));
await p.goto(BASE, { waitUntil: 'load' }); await listo(p);
await p.getByRole('button', { name: 'Ayuda y glosario' }).click();
const dlg = p.getByRole('dialog'); await dlg.waitFor();
const preg = (await dlg.innerText()).replace(/\s+/g, ' ');
await dlg.getByRole('tab', { name: 'Glosario' }).click(); await p.waitForTimeout(600);
const glo = (await dlg.innerText()).replace(/\s+/g, ' ');
await foto(p, 'EV-HU06-AYUDA-glosario');
await dlg.getByRole('button', { name: 'Cerrar la ayuda' }).click(); await p.waitForTimeout(500);
reg('AYU-02', 'CA3', 'El panel de ayuda trae preguntas frecuentes y, en la otra pestaña, el glosario (siglas como STEL y TWA); se cierra con su botón', `preguntas: ${preg.slice(60, 170)} · glosario: ${/STEL/.test(glo) && /TWA/.test(glo)}`, preg.length > 200 && /STEL/.test(glo) && /TWA/.test(glo) && (await p.getByRole('dialog').count()) === 0);
await p.getByRole('button', { name: 'Ayuda y glosario' }).click(); await p.getByRole('dialog').waitFor();
await p.locator(NAV + ' a', { hasText: 'Jornadas' }).click({ trial: true }).then(() => null, () => null);
const bloqueada = await p.evaluate(() => { const a = document.querySelector('nav a'); const r = a.getBoundingClientRect(); const el = document.elementFromPoint(r.x + 5, r.y + 5); return !a.contains(el); });
reg('AYU-03', 'CA3', 'Con el panel abierto el resto de la pantalla queda inactivo detrás (modal); al cerrarlo se puede seguir navegando', `pestañas cubiertas por el panel: ${bloqueada}`, bloqueada);
await p.keyboard.press('Escape');

// ───────── Panel y lo integrado (HU-08, HU-11, HU-18, HU-56) ─────────
await p.goto(BASE, { waitUntil: 'load' }); await listo(p);
await paso('INT-01', 'Integración', 'HU-08 · Veredicto por jornada: lista las jornadas con su estado (conforme / no conforme con alarmas) y contadores', async () => {
  const t = (await p.locator('main').innerText()).replace(/\s+/g, ' ');
  const filas = await p.locator('table tbody tr').count();
  return [`contadores: ${t.match(/No conforme\s*\d+\s*Con alarmas\s*\d+\s*Incompleta\s*\d+\s*Conforme\s*\d+/)?.[0]}; ${/18 nov. 2026/.test(t)}`, /VEREDICTO POR JORNADA/i.test(t) && /No conforme\s*1/.test(t) && /Conforme\s*5/.test(t)];
});
await paso('INT-02', 'Integración', 'HU-08 · «Abrir jornada» desde el veredicto fija el rango del día en la URL y lleva al detalle', async () => {
  const link = p.getByRole('link', { name: 'QA-HU06-A' }).first().or(p.getByRole('button', { name: 'QA-HU06-A' }).first());
  await link.first().click(); await p.waitForTimeout(4000);
  const u2 = new URL(p.url());
  await foto(p, 'EV-HU06-abrir-jornada');
  return [`${u2.pathname.replace(/^.*analisis-datos/, '/analisis-datos') || '/'}${u2.search}`, u2.searchParams.has('desde') && u2.searchParams.has('hasta') && u2.searchParams.get('equipo') === 'QA-HU06-A'];
});
await p.goto(BASE + '?equipo=QA-HU06-A&gas=H2S', { waitUntil: 'load' }); await listo(p);
await paso('INT-03', 'Integración', 'HU-11 · Panel: aviso de peligro cuando hay horas fuera de límite, resultado por gas y avisos de calidad agrupados', async () => {
  const t = (await p.locator('main').innerText()).replace(/\s+/g, ' ');
  await foto(p, 'EV-HU06-panel-h2s', true);
  return [`fuera de límite: ${/fuera de límite/i.test(t)}; resultado por gas: ${/RESULTADO POR GAS/i.test(t)}; avisos: ${(t.match(/observaci[oó]n(es)? de calidad|Muestreo irregular/i) ?? ['ninguno'])[0]}`, /fuera de límite/i.test(t) && /RESULTADO POR GAS/i.test(t)];
});
await paso('INT-04', 'Integración', 'HU-56 · Carrusel de gráficos: un gráfico a la vez, con flechas y selector («1 de N»)', async () => {
  const t0 = (await p.locator('main').innerText()).replace(/\s+/g, ' ');
  const x0 = t0.match(/(\d) de (\d)/)?.[0];
  await p.getByRole('button', { name: /siguiente|›|next/i }).first().click().catch(async () => { await p.locator('button:has-text("›"), button[aria-label*="iguiente"]').first().click(); });
  await p.waitForTimeout(800);
  const x1 = (await p.locator('main').innerText()).replace(/\s+/g, ' ').match(/(\d) de (\d)/)?.[0];
  return [`${x0} → ${x1}`, !!x0 && !!x1 && x0 !== x1];
});
await paso('INT-05', 'Integración', 'HU-56 · El asistente lateral solo se ve en el Panel (en otras pantallas está oculto) y sus preguntas rápidas responden con el resumen automático sin IA', async () => {
  await p.goto(BASE + '?equipo=QA-HU06-A&gas=H2S', { waitUntil: 'load' }); await listo(p);
  const visiblePanel = await p.getByText('Asistente de análisis').first().isVisible();
  await p.getByRole('button', { name: 'Resumir jornada' }).click(); await p.waitForTimeout(3500);
  const asist = (await p.locator('aside, [class*="fixed"]').allInnerTexts()).join(' ').replace(/\s+/g, ' ');
  await foto(p, 'EV-HU06-asistente');
  const resp = (await p.getByText('Asistente de análisis').first().locator('xpath=ancestor::*[self::aside or self::div][3]').innerText().catch(() => asist)).replace(/\s+/g, ' ');
  await p.locator(NAV + ' a', { hasText: 'Jornadas' }).click(); await p.waitForURL(/jornadas/); await p.waitForTimeout(2500);
  const visibleJornadas = await p.getByText('Asistente de análisis').first().isVisible().catch(() => false);
  await p.locator(NAV + ' a', { hasText: 'Panel' }).click(); await p.waitForTimeout(2500);
  const conservada = (await p.locator('body').innerText()).replace(/\s+/g, ' ');
  const sigue = /Resumir jornada/.test(conservada) && !/Consulta las lecturas de H.S y genera un resumen de la jornada\./.test(conservada.replace(/\s+/g, ' ')) ;
  return [`visible en Panel=${visiblePanel}; en Jornadas=${visibleJornadas}; conversación tras ir a Jornadas y volver: ${sigue ? 'se conserva' : 'vuelve al estado inicial'}`, visiblePanel && !visibleJornadas && sigue];
});

// ───────── Simulación (HU-18) entre pantallas ─────────
await p.goto(BASE + '?equipo=QA-HU06-A&gas=H2S', { waitUntil: 'load' }); await listo(p);
await paso('SIM-01', 'Integración', 'HU-18 · Simulación: «Simular escenario» abre el modo, y al pasar a Jornadas la tabla marca «Escenario simulado»; en Reportes el PDF queda bloqueado; al salir se habilita', async () => {
  await p.getByRole('button', { name: 'Simular escenario' }).click(); await p.waitForTimeout(1500);
  await foto(p, 'EV-HU06-simulacion-abierta');
  const tSim = (await p.locator('main').innerText()).replace(/\s+/g, ' ');
  const campos = p.locator('main input[type="number"]'); const nc = await campos.count();
  if (nc > 0) { await campos.first().fill('3'); await p.waitForTimeout(500); }
  const aplicar = p.getByRole('button', { name: /aplicar|simular|calcular/i }).first();
  if (await aplicar.count()) await aplicar.click().catch(() => {});
  await p.waitForTimeout(2500);
  await p.locator(NAV + ' a', { hasText: 'Jornadas' }).click(); await p.waitForURL(/jornadas/); await p.waitForTimeout(3500);
  const tJ = (await p.locator('main').innerText()).replace(/\s+/g, ' ');
  await foto(p, 'EV-HU06-simulacion-jornadas');
  await p.locator(NAV + ' a', { hasText: 'Reportes' }).click(); await p.waitForURL(/reportes/); await p.waitForTimeout(3500);
  const pdf = p.getByRole('button', { name: /PDF/i }).first();
  const bloq = (await pdf.count()) ? await pdf.isDisabled() : null;
  const tR = (await p.locator('main').innerText()).replace(/\s+/g, ' ');
  await foto(p, 'EV-HU06-simulacion-reportes');
  return [`campos de simulación: ${nc}; Jornadas dice «Escenario simulado»: ${/Escenario simulado/i.test(tJ)}; Reportes: botón PDF deshabilitado=${bloq}; texto: ${(tR.match(/[^.]*simula[^.]*\./i) ?? [''])[0].slice(0, 120)}`, /Escenario simulado/i.test(tJ) && bloq === true];
});
await paso('SIM-02', 'Integración', 'HU-18 · Al salir de la simulación el PDF de Reportes se habilita y Jornadas deja de marcar el escenario', async () => {
  await p.locator(NAV + ' a', { hasText: 'Panel' }).click(); await p.waitForTimeout(3000);
  const salir = p.getByRole('button', { name: /salir|quitar|restablecer|volver a los datos/i }).first();
  if (await salir.count()) await salir.click(); await p.waitForTimeout(2000);
  await p.locator(NAV + ' a', { hasText: 'Reportes' }).click(); await p.waitForURL(/reportes/); await p.waitForTimeout(3500);
  const pdf = p.getByRole('button', { name: /PDF/i }).first();
  return [`botón PDF deshabilitado=${(await pdf.count()) ? await pdf.isDisabled() : 'no existe'}`, (await pdf.count()) > 0 && (await pdf.isDisabled()) === false];
});
await paso('REP-01', 'Integración', 'Reportes: el PDF del reporte se genera (la petición al API responde 200 y se descarga un PDF)', async () => {
  const [resp] = await Promise.all([p.waitForResponse((r) => /reporte/.test(r.url()) && r.request().method() === 'GET', { timeout: 60000 }), p.getByRole('button', { name: /PDF/i }).first().click()]);
  const cab = resp.headers()['content-type'] ?? '';
  return [`${resp.status()} ${cab}`, resp.status() === 200 && /pdf/i.test(cab)];
});

// ───────── Responsivo ─────────
const m = await sesion('admin.qahu06@qa-hu06.example.com', 390);
const resp = [];
for (const [r, nombre] of RUTAS) { await m.goto(BASE + r, { waitUntil: 'load' }); await m.waitForTimeout(4500); resp.push(`${nombre}:${await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)}`); if (r === '' || r === '/importar') await foto(m, 'EV-HU06-movil-' + (r.replace('/', '') || 'panel')); }
reg('RSP-01', 'CA1', 'En un teléfono (390 px) las 7 pantallas no se desbordan en horizontal (diferencia de ancho en px)', resp.join(' '), resp.every((x) => Number(x.split(':')[1]) <= 1));
reg('ERR-01', 'General', 'Sin errores de JavaScript durante todo el recorrido', `${errs.length} errores ${errs.slice(0, 2).join(' ; ')}`, errs.length === 0);
writeFileSync(S + 'ui06_resultados.json', JSON.stringify(res, null, 1));
await b.close();
