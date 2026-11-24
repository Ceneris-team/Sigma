import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { CLAVE, S } from './lib.mjs';
const require = createRequire('C:/Proyectos/CERVEMANT/apps/client/package.json');
const { chromium } = require('@playwright/test');
const res = [];
const reg = (id, ca, prueba, obt, ok) => { res.push({ id, ca, prueba, obtenido: String(obt).replace(/\s+/g, ' ').slice(0, 320), ok: !!ok }); console.log((ok ? 'OK   ' : 'FALLA') + ' ' + id + ' ' + prueba.slice(0, 100) + ' :: ' + String(obt).replace(/\s+/g, ' ').slice(0, 280)); };
const paso = async (id, ca, prueba, fn) => { try { const [obt, ok] = await fn(); reg(id, ca, prueba, obt, ok); } catch (e) { reg(id, ca, prueba, 'ERROR DE LA PRUEBA: ' + String(e.message).split('\n')[0], false); } };
const BASE = 'http://localhost:3002/espacios/QAHU06/analisis-datos';
const NAV = 'nav[aria-label="Pantallas del módulo de gases"]';
const b = await chromium.launch({ channel: 'msedge' });
const errs = [];
async function sesion(correo) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'es-PE', timezoneId: 'America/Lima', acceptDownloads: true });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:3002/login'); await p.fill('input[type="email"]', correo); await p.fill('input[type="password"]', CLAVE); await p.keyboard.press('Enter');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 90000 }).catch(() => {});
  return p;
}
const foto = (p, n, full = false) => p.screenshot({ path: S + `capturas/${n}.png`, fullPage: full });
const listo = async (p) => { await p.getByRole('heading', { name: 'Análisis de gases' }).waitFor({ timeout: 90000 }); await p.waitForTimeout(5000); };
const txt = async (p) => (await p.locator('main').innerText()).replace(/\s+/g, ' ');
const p = await sesion('admin.qahu06@qa-hu06.example.com');

await paso('NAV-08', 'CA1', 'Rodeo del defecto de filtros: en el Panel sin filtros, el segundo intento de elegir H₂S sí se aplica', async () => {
  await p.goto(BASE, { waitUntil: 'load' }); await listo(p);
  const sel = p.locator('select').nth(1); const v = (await sel.evaluate((e) => [...e.options].map((o) => o.value))).find((x) => /H2S/.test(x));
  await sel.selectOption(v); await p.waitForTimeout(3000);
  const t1 = await sel.evaluate((e) => e.options[e.selectedIndex].text.slice(0, 12));
  await sel.selectOption(v); await p.waitForTimeout(4000);
  const t2 = await sel.evaluate((e) => e.options[e.selectedIndex].text.slice(0, 12));
  return [`tras el 1.er intento: ${t1}; tras el 2.º: ${t2}; URL ${new URL(p.url()).search}`, /H/.test(t2) && /H.S/.test(t2)];
});
await p.goto(BASE + '?equipo=QA-HU06-A&gas=H2S', { waitUntil: 'load' }); await listo(p);
await paso('INT-05', 'Integración', 'HU-56 · El asistente lateral solo se ve en el Panel; «Resumir jornada» responde (resumen automático sin IA) y la conversación sobrevive a ir a Jornadas y volver', async () => {
  const ver = () => p.getByText('Asistente de análisis').first().isVisible().catch(() => false);
  const caja = () => p.getByText('Asistente de análisis').first().locator('xpath=ancestor::*[contains(@class,"fixed") or self::aside][1]');
  const enPanel = await ver();
  await p.getByRole('button', { name: 'Resumir jornada' }).click(); await p.waitForTimeout(5000);
  await foto(p, 'EV-HU06-asistente-respuesta');
  const a1 = (await caja().innerText().catch(() => '')).replace(/\s+/g, ' ');
  await p.locator(NAV + ' a', { hasText: 'Jornadas' }).click(); await p.waitForURL(/jornadas/); await p.waitForTimeout(3000);
  const enJornadas = await ver();
  await p.locator(NAV + ' a', { hasText: 'Panel' }).click(); await p.waitForURL((u) => !/jornadas/.test(u.pathname)); await p.waitForTimeout(4000);
  const a2 = (await caja().innerText().catch(() => '')).replace(/\s+/g, ' ');
  await foto(p, 'EV-HU06-asistente-tras-volver');
  const respondio = a1.length > 250 && !/Consulta las lecturas de/.test(a1);
  return [`visible en Panel=${enPanel}; en Jornadas=${enJornadas}; respuesta=${respondio} (${a1.length} car.); tras volver ${a2.length} car.; misma conversación=${a2.slice(0, 250) === a1.slice(0, 250)}`, enPanel && !enJornadas && respondio && a2.slice(0, 250) === a1.slice(0, 250)];
});
await p.goto(BASE + '?equipo=QA-HU06-A&gas=H2S', { waitUntil: 'load' }); await listo(p);
await paso('SIM-01', 'Integración', 'HU-18 · «Simular escenario» con una alarma baja válida (5 ppm) se aplica; Jornadas marca «Escenario simulado» y Reportes bloquea el PDF', async () => {
  const antes = (await txt(p)).match(/(\d+) h?o?r?a?s? fuera de l[ií]mite/i)?.[0];
  await p.getByRole('button', { name: 'Simular escenario' }).click(); await p.waitForTimeout(1200);
  await p.getByText('ALARMA BAJA (ACCIÓN) (PPM)').locator('xpath=following::input[1]').fill('5');
  await p.getByRole('button', { name: 'Aplicar escenario' }).click(); await p.waitForTimeout(4000);
  await foto(p, 'EV-HU06-simulacion-aplicada');
  const tP = await txt(p);
  const error = /debe ser menor/.test(tP);
  await p.locator(NAV + ' a', { hasText: 'Jornadas' }).click(); await p.waitForURL(/jornadas/); await p.waitForTimeout(4000);
  const tJ = await txt(p); await foto(p, 'EV-HU06-simulacion-jornadas');
  await p.locator(NAV + ' a', { hasText: 'Reportes' }).click(); await p.waitForURL(/reportes/); await p.waitForTimeout(3500);
  const pdf = p.getByRole('button', { name: /PDF/i }).first();
  const bloq = (await pdf.count()) ? await pdf.isDisabled() : null;
  await foto(p, 'EV-HU06-simulacion-reportes');
  return [`error de validación=${error}; Jornadas «Escenario simulado»=${/Escenario simulado/i.test(tJ)}; PDF deshabilitado=${bloq}; Jornadas dice: ${(tJ.match(/[^.]*simulad[^.]*\./i) ?? [''])[0].slice(0, 140)}`, !error && /Escenario simulado/i.test(tJ) && bloq === true];
});
await paso('SIM-02', 'Integración', 'HU-18 · «Salir de la simulación» habilita otra vez el PDF y Jornadas deja de marcar el escenario', async () => {
  await p.locator(NAV + ' a', { hasText: 'Panel' }).click(); await p.waitForURL((u) => !/reportes/.test(u.pathname)); await p.waitForTimeout(3500);
  await p.getByRole('button', { name: 'Salir de la simulación' }).click(); await p.waitForTimeout(2500);
  await p.locator(NAV + ' a', { hasText: 'Jornadas' }).click(); await p.waitForURL(/jornadas/); await p.waitForTimeout(3000);
  const sigue = /Escenario simulado/i.test(await txt(p));
  await p.locator(NAV + ' a', { hasText: 'Reportes' }).click(); await p.waitForURL(/reportes/); await p.waitForTimeout(3500);
  const pdf = p.getByRole('button', { name: /PDF/i }).first();
  return [`Jornadas aún marca escenario=${sigue}; PDF deshabilitado=${(await pdf.count()) ? await pdf.isDisabled() : 'no existe'}`, !sigue && (await pdf.isDisabled()) === false];
});

// ───────── CA-2 · importación como pantalla propia (espacio vacío QAHU06I) ─────────
const q = await sesion('admin.qahu06i@qa-hu06.example.com');
const VAC = 'http://localhost:3002/espacios/QAHU06I/analisis-datos';
const vacios = [];
for (const r of ['', '/jornadas', '/reportes']) { await q.goto(VAC + r, { waitUntil: 'load' }); await listo(q); vacios.push(`${r || '/panel'}: ${(await txt(q)).replace(/^.*Configuración\s*/, '').slice(0, 110)}`); if (r === '') await foto(q, 'EV-HU06-vacio-panel'); }
reg('IMP-00', 'CA2', 'Con el espacio sin lecturas el Panel, Jornadas y Reportes muestran un estado vacío que explica qué hacer (sin errores)', vacios.join(' · '), vacios.every((v) => v.length > 25) && errs.length === 0);
writeFileSync(S + 'ui06c_resultados.json', JSON.stringify(res, null, 1));
await b.close();
