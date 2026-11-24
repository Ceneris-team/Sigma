// HU-06 · segunda tanda: filtros en pestañas, carrusel, asistente, simulación completa, PDF y desborde móvil.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { CLAVE, S } from './lib.mjs';
const require = createRequire('C:/Proyectos/CERVEMANT/apps/client/package.json');
const { chromium } = require('@playwright/test');
const res = [];
const reg = (id, ca, prueba, obt, ok) => { res.push({ id, ca, prueba, obtenido: String(obt).replace(/\s+/g, ' ').slice(0, 320), ok: !!ok }); console.log((ok ? 'OK   ' : 'FALLA') + ' ' + id + ' ' + prueba.slice(0, 100) + ' :: ' + String(obt).replace(/\s+/g, ' ').slice(0, 260)); };
const paso = async (id, ca, prueba, fn) => { try { const [obt, ok] = await fn(); reg(id, ca, prueba, obt, ok); } catch (e) { reg(id, ca, prueba, 'ERROR DE LA PRUEBA: ' + String(e.message).split('\n')[0], false); } };
const BASE = 'http://localhost:3002/espacios/QAHU06/analisis-datos';
const NAV = 'nav[aria-label="Pantallas del módulo de gases"]';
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
const txt = async (p) => (await p.locator('main').innerText()).replace(/\s+/g, ' ');
const p = await sesion('admin.qahu06@qa-hu06.example.com');

// A · el gas elegido debe viajar a las otras pantallas
await p.goto(BASE, { waitUntil: 'load' }); await listo(p);
const selGas = p.locator('select').nth(1);
const h2s = (await selGas.evaluate((e) => [...e.options].map((o) => ({ v: o.value, t: o.text })))).find((o) => /H₂S|H2S/.test(o.t));
await selGas.selectOption(h2s.v); await p.waitForTimeout(6000);
const hrefs = await p.locator(NAV + ' a').evaluateAll((l) => l.map((a) => a.getAttribute('href').replace(/^.*analisis-datos/, '')));
const urlAhora = new URL(p.url()).search;
await p.locator(NAV + ' a', { hasText: 'Jornadas' }).click(); await p.waitForURL(/jornadas/); await listo(p);
const gasJ = await p.locator('select').nth(1).inputValue();
reg('NAV-04', 'CA1', 'Los filtros viajan por la URL: tras elegir H₂S en el Panel, la URL y los enlaces de las pestañas llevan gas=H₂S, y al pasar a Jornadas el gas se conserva', `URL del Panel: ${urlAhora}; enlace a Jornadas: ${hrefs[2]}; gas en Jornadas: ${gasJ === h2s.v ? 'H2S' : gasJ}`, /gas=H2S/.test(urlAhora) && hrefs.every((h) => /gas=H2S/.test(h)) && gasJ === h2s.v);
// B · carrusel (contador propio, no el «1 de 3 con horas fuera»)
await p.goto(BASE + '?equipo=QA-HU06-A&gas=H2S', { waitUntil: 'load' }); await listo(p);
await paso('INT-04', 'Integración', 'HU-56 · Carrusel de gráficos: un gráfico a la vez, con selector («1 de N») y flechas; la flecha avanza al siguiente', async () => {
  const sec = p.getByText('Explorar gráficos').first().locator('xpath=ancestor::div[contains(@class,"flex") or self::section][2]');
  const cont = p.locator('text=/^\\d de \\d$/').first();
  const x0 = await cont.innerText();
  await p.getByRole('button', { name: /siguiente/i }).first().click().catch(async () => { await cont.locator('xpath=following::button[1]').click(); });
  await p.waitForTimeout(1200);
  const x1 = await cont.innerText();
  const titulo = await p.getByRole('tab').allInnerTexts();
  return [`${x0} → ${x1}; vistas: ${titulo.join(' | ').slice(0, 130)}`, x0 !== x1];
});
// C · asistente lateral y su conversación
await p.goto(BASE + '?equipo=QA-HU06-A&gas=H2S', { waitUntil: 'load' }); await listo(p);
await paso('INT-05', 'Integración', 'HU-56 · El asistente lateral solo se ve en el Panel; su conversación sobrevive a ir a Jornadas y volver', async () => {
  const ver = () => p.getByText('Asistente de análisis').first().isVisible().catch(() => false);
  const enPanel = await ver();
  await p.getByRole('button', { name: '¿Qué gases salieron de su límite?' }).click(); await p.waitForTimeout(4500);
  await foto(p, 'EV-HU06-asistente-respuesta');
  const lat = p.locator('aside').first();
  const a1 = (await p.getByText('Asistente de análisis').first().locator('xpath=ancestor::*[contains(@class,"fixed") or self::aside][1]').innerText().catch(() => '')).replace(/\s+/g, ' ');
  await p.locator(NAV + ' a', { hasText: 'Jornadas' }).click(); await p.waitForURL(/jornadas/); await p.waitForTimeout(3000);
  const enJornadas = await ver();
  await p.locator(NAV + ' a', { hasText: 'Panel' }).click(); await p.waitForURL((u) => !/jornadas/.test(u.pathname)); await p.waitForTimeout(4000);
  const a2 = (await p.getByText('Asistente de análisis').first().locator('xpath=ancestor::*[contains(@class,"fixed") or self::aside][1]').innerText().catch(() => '')).replace(/\s+/g, ' ');
  await foto(p, 'EV-HU06-asistente-tras-volver');
  const respondio = /H.S|límite|fuera/i.test(a1) && a1.length > 150;
  return [`Panel=${enPanel}; Jornadas=${enJornadas}; respuesta recibida=${respondio} (${a1.length} car.); tras volver ${a2.length} car.; misma conversación=${a2.slice(0, 200) === a1.slice(0, 200)}`, enPanel && !enJornadas && respondio && a2.length >= a1.length * 0.8];
});
// D · simulación completa
await p.goto(BASE + '?equipo=QA-HU06-A&gas=H2S', { waitUntil: 'load' }); await listo(p);
await paso('SIM-01', 'Integración', 'HU-18 · «Simular escenario» + «Aplicar escenario» (alarma baja 20): el Panel recalcula; Jornadas marca «Escenario simulado»; Reportes bloquea el PDF', async () => {
  await p.getByRole('button', { name: 'Simular escenario' }).click(); await p.waitForTimeout(1200);
  const inputs = p.locator('main input').filter({ hasNot: p.locator('[type=checkbox]') });
  const baja = p.getByText('ALARMA BAJA (ACCIÓN) (PPM)').locator('xpath=following::input[1]');
  await baja.fill('20'); await p.getByRole('button', { name: 'Aplicar escenario' }).click(); await p.waitForTimeout(3500);
  await foto(p, 'EV-HU06-simulacion-aplicada');
  const tP = await txt(p);
  await p.locator(NAV + ' a', { hasText: 'Jornadas' }).click(); await p.waitForURL(/jornadas/); await p.waitForTimeout(3500);
  const tJ = await txt(p); await foto(p, 'EV-HU06-simulacion-jornadas');
  await p.locator(NAV + ' a', { hasText: 'Reportes' }).click(); await p.waitForURL(/reportes/); await p.waitForTimeout(3500);
  const pdf = p.getByRole('button', { name: /PDF/i }).first();
  const bloq = (await pdf.count()) ? await pdf.isDisabled() : null;
  await foto(p, 'EV-HU06-simulacion-reportes');
  return [`Panel simulado: ${/simulaci/i.test(tP)}; Jornadas «Escenario simulado»: ${/Escenario simulado/i.test(tJ)}; Reportes PDF deshabilitado: ${bloq}`, /Escenario simulado/i.test(tJ) && bloq === true];
});
await paso('SIM-02', 'Integración', 'HU-18 · «Salir de la simulación» habilita otra vez el PDF y Jornadas deja de marcar el escenario', async () => {
  await p.locator(NAV + ' a', { hasText: 'Panel' }).click(); await p.waitForURL((u) => !/reportes/.test(u.pathname)); await p.waitForTimeout(3500);
  await p.getByRole('button', { name: 'Salir de la simulación' }).click(); await p.waitForTimeout(2500);
  await p.locator(NAV + ' a', { hasText: 'Jornadas' }).click(); await p.waitForURL(/jornadas/); await p.waitForTimeout(3000);
  const sigue = /Escenario simulado/i.test(await txt(p));
  await p.locator(NAV + ' a', { hasText: 'Reportes' }).click(); await p.waitForURL(/reportes/); await p.waitForTimeout(3500);
  const pdf = p.getByRole('button', { name: /PDF/i }).first();
  const bloq = (await pdf.count()) ? await pdf.isDisabled() : 'no existe';
  return [`Jornadas aún marca escenario: ${sigue}; PDF deshabilitado: ${bloq}`, !sigue && bloq === false];
});
await paso('REP-01', 'Integración', 'Reportes: el PDF se genera y se descarga (petición 200 con contenido PDF)', async () => {
  const [resp] = await Promise.all([p.waitForResponse((r) => /reporte/.test(r.url()) && r.request().method() === 'GET', { timeout: 60000 }), p.getByRole('button', { name: /PDF/i }).first().click()]);
  return [`${resp.status()} ${resp.headers()['content-type'] ?? ''}`, resp.status() === 200 && /pdf/i.test(resp.headers()['content-type'] ?? '')];
});
// E · desborde en móvil: ¿es del módulo o del marco general?
const m = await sesion('admin.qahu06@qa-hu06.example.com', 390);
const medir = async (url) => { await m.goto(url, { waitUntil: 'load' }); await m.waitForTimeout(5000); return m.evaluate(() => { const ancho = document.documentElement.clientWidth; const culpables = [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.right > ancho + 1 && r.width > 0 && getComputedStyle(e).position !== 'fixed'; }).slice(0, 4).map((e) => `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0].slice(0, 30)}(${Math.round(e.getBoundingClientRect().right - ancho)}px)`); return { sobra: document.documentElement.scrollWidth - ancho, culpables }; }); };
const inicio = await medir('http://localhost:3002/espacios/QAHU06/inicio');
const panel = await medir(BASE);
const imp = await medir(BASE + '/importar');
await foto(m, 'EV-HU06-movil-importar');
reg('RSP-01', 'CA1', 'En un teléfono (390 px) las pantallas del módulo no desbordan; se compara con «Inicio» para saber si el desborde es del módulo o del marco general', `Inicio: ${inicio.sobra}px; Panel: ${panel.sobra}px (${panel.culpables.join(', ')}); Importar: ${imp.sobra}px (${imp.culpables.join(', ')})`, panel.sobra <= 1 && imp.sobra <= 1);
reg('ERR-02', 'General', 'Sin errores de JavaScript en esta tanda', `${errs.length} errores ${errs.slice(0, 2).join(' ; ')}`, errs.length === 0);
writeFileSync(S + 'ui06b_resultados.json', JSON.stringify(res, null, 1));
await b.close();
