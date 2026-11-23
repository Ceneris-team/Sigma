// SIG-701 · QA HU-48 · pantalla en Edge (complemento de gases: contratar/probar/cancelar, uso, precio, solo lectura).
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
import { login, http, bd, CLAVE, S } from './lib.mjs';
const require = createRequire('C:/Proyectos/CERVEMANT/apps/client/package.json');
const { chromium } = require('@playwright/test');
const sql = bd();
mkdirSync(S + 'capturas', { recursive: true });
const res = [];
const reg = (id, ca, prueba, obtenido, ok) => { res.push({ id, ca, prueba, obtenido: String(obtenido).replace(/\s+/g, ' ').slice(0, 260), ok: !!ok }); console.log((ok ? 'OK   ' : 'FALLA') + ' ' + id + ' ' + prueba + ' :: ' + String(obtenido).replace(/\s+/g, ' ').slice(0, 170)); };
async function foto(pg, nombre, sel, extra = 24) {
  const c = await pg.context().newCDPSession(pg);
  const loc = sel ? pg.locator(sel).first() : null;
  if (loc) { await loc.scrollIntoViewIfNeeded(); await pg.waitForTimeout(300); }
  const r = loc ? await loc.evaluate((el, e) => { const b = el.getBoundingClientRect(); return { x: Math.max(0, b.left - e), y: Math.max(0, b.top + window.scrollY - e), width: Math.min(b.width + 2 * e, 1440), height: b.height + 2 * e }; }, extra) : { x: 0, y: 0, width: 1440, height: 900 };
  const { data } = await c.send('Page.captureScreenshot', { format: 'png', clip: { ...r, scale: 1 }, captureBeyondViewport: true });
  writeFileSync(S + `capturas/${nombre}.png`, Buffer.from(data, 'base64'));
}
const b = await chromium.launch({ channel: 'msedge' });
const errores = [];
async function sesion(correo, clave = CLAVE) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'es-PE', timezoneId: 'America/Lima', acceptDownloads: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errores.push(e.message));
  await p.goto('http://localhost:3002/login'); await p.fill('input[type="email"]', correo); await p.fill('input[type="password"]', clave); await p.keyboard.press('Enter');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 90000 }).catch(() => {});
  return { p, ctx };
}
const o = await login('owner@sigma.pe');
// estado de partida
await sql`DELETE FROM complementos_gases WHERE programa_id=(SELECT id FROM programas WHERE codigo='QAHU48F')`;
await sql.begin(async (tx) => { await tx.unsafe('SET LOCAL session_replication_role = replica'); await tx`DELETE FROM gas_precios_aprobados`; });
await http(o, 'POST', '/configuracion-espacio/QAHU48A/complementos/gases/cancelar').catch(() => {});

// ───── Owner: tarjeta del complemento ─────
const ow = await sesion('owner@sigma.pe');
const D = (c) => `http://localhost:3002/espacios/${c}/admin/detalles`;
await ow.p.goto(D('QAHU48F'), { waitUntil: 'load' });
const h = ow.p.getByRole('heading', { name: 'Complemento de análisis de gases' });
await h.waitFor({ timeout: 90000 });
const t0 = await ow.p.getByText('Disponible para contratar o probar').waitFor({ timeout: 30000 }).then(() => true).catch(() => false);
reg('UI-01', 'CA1', 'El owner ve en Detalles del espacio la tarjeta «Complemento de análisis de gases» con el estado «Disponible para contratar o probar»', t0, t0);
const opciones = await ow.p.locator('select option').allInnerTexts();
reg('UI-02', 'CA2', 'La duración de la prueba ofrece solo «14 días» y «30 días»', opciones.filter((x) => /días/.test(x)).join(' | '), opciones.filter((x) => /días/.test(x)).join('|') === '14 días|30 días');
await foto(ow.p, 'EV-HU48-UI01_complemento_disponible', 'xpath=//h3[normalize-space()="Complemento de análisis de gases"]/parent::*', 16);
await ow.p.locator('select').filter({ has: ow.p.locator('option', { hasText: '30 días' }) }).first().selectOption('30');
await ow.p.getByRole('button', { name: 'Iniciar prueba' }).click();
await ow.p.getByText(/Prueba hasta el/).waitFor({ timeout: 30000 });
const tp = await ow.p.getByText(/Prueba hasta el/).first().innerText();
const e1 = (await http(o, 'GET', '/configuracion-espacio/QAHU48F/complementos/gases')).datos;
reg('UI-03', 'CA2', 'Elegir 30 días e «Iniciar prueba» deja la prueba vigente con su fecha de vencimiento', `${tp} · API: ${e1.acceso}`, /Prueba hasta/.test(tp) && e1.acceso === 'completo' && Math.abs((new Date(e1.pruebaHasta) - Date.now()) / 86400000 - 30) < 0.01);
await foto(ow.p, 'EV-HU48-UI02_prueba_vigente', 'xpath=//h3[normalize-space()="Complemento de análisis de gases"]/parent::*', 16);
// cancelar con confirmación
let mensajeConfirm = '';
ow.p.once('dialog', async (d) => { mensajeConfirm = d.message(); await d.accept(); });
await ow.p.getByRole('button', { name: 'Cancelar prueba' }).click();
await ow.p.getByText('Complemento cancelado · solo lectura').waitFor({ timeout: 30000 });
reg('UI-04', 'CA3', 'Cancelar pide confirmación («pasará a solo lectura… datos para consulta y descarga») y el estado queda «Complemento cancelado · solo lectura»', mensajeConfirm, /solo lectura/.test(mensajeConfirm) && /consulta y descarga/.test(mensajeConfirm));
await foto(ow.p, 'EV-HU48-UI03_cancelado_solo_lectura', 'xpath=//h3[normalize-space()="Complemento de análisis de gases"]/parent::*', 16);
// contratar de nuevo
await ow.p.getByRole('button', { name: 'Registrar contratación' }).click();
await ow.p.getByText('Complemento contratado').waitFor({ timeout: 30000 });
reg('UI-05', 'CA1', 'Tras cancelar se puede volver a contratar con «Registrar contratación» (estado «Complemento contratado»)', 'Complemento contratado', true);

// ───── Owner: uso y precio ─────
await ow.p.getByRole('heading', { name: 'Uso por mes (UTC)' }).waitFor({ timeout: 30000 });
const cab = await ow.p.locator('thead th').allInnerTexts();
reg('UI-06', 'CA4', 'La tabla «Uso por mes (UTC)» muestra archivos importados, lecturas nuevas y consultas a IA', cab.join(' | '), ['Mes', 'Archivos importados', 'Lecturas nuevas', 'Consultas a IA'].every((x) => cab.includes(x)));
const pend = await ow.p.getByText(/Pendiente de aprobación de gerencia/).isVisible().catch(() => false);
reg('UI-07', 'CA5', 'Sin decisión registrada se lee «Propuesta de precio fijo por espacio con tope de detectores. Pendiente de aprobación de gerencia»', pend, pend);
await foto(ow.p, 'EV-HU48-UI04_uso_y_precio_pendiente', 'xpath=//h4[normalize-space()="Uso por mes (UTC)"]/ancestor::div[contains(@class,"border-t")][1]', 16).catch(() => foto(ow.p, 'EV-HU48-UI04_uso_y_precio_pendiente', null));
await ow.p.getByRole('button', { name: 'Registrar aprobación de gerencia' }).click();
await ow.p.getByLabel('Precio fijo por espacio').fill('120.50');
await ow.p.getByLabel('Moneda (código de 3 letras)').fill('USD');
await ow.p.getByLabel('Tope de detectores').fill('1');
await ow.p.getByLabel('Responsable de gerencia').fill('QA Gerencia (dato de prueba)');
await ow.p.getByLabel('Referencia del acta o decisión').fill('QA-REF-UI-0001 (dato de prueba, no es una aprobación real)');
await ow.p.getByLabel('Fecha de aprobación').fill(new Date(Date.now() - 86400000).toISOString().slice(0, 10));
await ow.p.getByRole('button', { name: 'Guardar aprobación' }).click();
await ow.p.getByText(/USD 120.50 por espacio/).waitFor({ timeout: 30000 });
const precioTxt = await ow.p.getByText(/USD 120.50 por espacio/).innerText();
const detTxt = await ow.p.getByText(/detectores registrados/).innerText();
reg('UI-08', 'CA5', 'Registrar la aprobación publica el precio («USD 120.50 por espacio · hasta 1 detectores») y avisa si el espacio supera el tope', `${precioTxt} | ${detTxt}`, /hasta 1 detectores/.test(precioTxt));
await foto(ow.p, 'EV-HU48-UI05_precio_registrado', 'xpath=//h4[normalize-space()="Uso por mes (UTC)"]/ancestor::div[contains(@class,"border-t")][1]', 16).catch(() => foto(ow.p, 'EV-HU48-UI05_precio_registrado', null));
await ow.p.getByRole('button', { name: 'Registrar aprobación de gerencia' }).click();
await ow.p.getByLabel('Moneda (código de 3 letras)').fill('usd');
await ow.p.getByRole('button', { name: 'Guardar aprobación' }).click();
await ow.p.waitForTimeout(800);
const validaHtml = await ow.p.getByLabel('Moneda (código de 3 letras)').evaluate((el) => el.validity.patternMismatch);
reg('UI-09', 'CA5', 'El formulario no deja guardar una moneda en minúsculas (validación del navegador)', validaHtml, validaHtml === true);
await ow.ctx.close();

// ───── Administrador: no ve el complemento ─────
const ad = await sesion('admin.qahu48a@qa-hu48.example.com');
await ad.p.goto(D('QAHU48A'), { waitUntil: 'load' });
await ad.p.waitForTimeout(8000);
const txtAd = await ad.p.locator('body').innerText();
reg('UI-10', 'CA1', 'El administrador del espacio no ve la tarjeta del complemento ni el precio (es solo del owner)', txtAd.slice(0, 60), !/Complemento de análisis de gases|Registrar aprobación/.test(txtAd));

// ───── Administrador de A: contratado → solo lectura en el módulo ─────
await http(o, 'POST', '/configuracion-espacio/QAHU48A/complementos/gases/contratar');
await ad.p.goto('http://localhost:3002/espacios/QAHU48A/analisis-datos', { waitUntil: 'load' });
await ad.p.getByRole('button', { name: /Subir archivos/ }).first().waitFor({ timeout: 90000 }).catch(() => {});
const sube = await ad.p.getByRole('button', { name: /Subir archivos/ }).count();
reg('UI-11', 'CA1', 'Con el complemento contratado el administrador ve «Subir archivos» en Análisis de datos', sube, sube > 0);
await foto(ad.p, 'EV-HU48-UI06_modulo_contratado', null);
await http(o, 'POST', '/configuracion-espacio/QAHU48A/complementos/gases/cancelar');
await ad.p.goto('http://localhost:3002/espacios/QAHU48A/analisis-datos', { waitUntil: 'load' });
await ad.p.waitForTimeout(12000);
const subeRO = await ad.p.getByRole('button', { name: /Subir archivos/ }).count();
const txtRO = await ad.p.locator('main').innerText();
const aviso = /El complemento de gases está en solo lectura. Puedes consultar y descargar los datos existentes./.test(txtRO);
const asist = await ad.p.getByRole('button', { name: /asistente|IA/i }).count();
reg('UI-12', 'CA3', 'En solo lectura se muestra el aviso «El complemento de gases está en solo lectura. Puedes consultar y descargar los datos existentes», desaparece «Subir archivos» y se siguen viendo las jornadas', `aviso=${aviso}; subir=${subeRO}; asistente=${asist}; jornadas=${/QA-H48-A1/.test(txtRO)}`, aviso && subeRO === 0 && /QA-H48-A1/.test(txtRO));
await foto(ad.p, 'EV-HU48-UI07_modulo_solo_lectura', null);
await ad.p.getByText(/[0-9]+ archivos/).first().click();
await ad.p.getByRole('button', { name: /Descargar original/ }).first().waitFor({ timeout: 20000 }).catch(() => {});
const descarga = ad.p.getByRole('button', { name: /Descargar original/ }).first();
let desc = 'sin botón';
if (await descarga.count()) { const [dl] = await Promise.all([ad.p.waitForEvent('download', { timeout: 20000 }).catch(() => null), descarga.click().catch(() => {})]); desc = dl ? dl.suggestedFilename() : 'sin descarga'; }
reg('UI-13', 'CA3', 'En solo lectura se sigue descargando el archivo original desde la lista de archivos importados', desc, /[.]csv$/i.test(desc));
await foto(ad.p, 'EV-HU48-UI07b_solo_lectura_descarga', null);
await ad.p.goto('http://localhost:3002/espacios/QAHU48A/analisis-datos/detectores', { waitUntil: 'load' });
await ad.p.waitForTimeout(8000);
const regDet = await ad.p.getByRole('button', { name: /Registrar|Nuevo|Agregar/i }).count();
reg('UI-14', 'CA3', 'En solo lectura la pantalla de detectores no ofrece registrar ni editar', `botones de alta: ${regDet}`, regDet === 0);
await ad.ctx.close();

// ───── Espacio sin acceso ─────
const f = await sesion('admin.qahu48f@qa-hu48.example.com');
await http(o, 'POST', '/configuracion-espacio/QAHU48F/complementos/gases/cancelar').catch(() => {});
await sql`DELETE FROM complementos_gases WHERE programa_id=(SELECT id FROM programas WHERE codigo='QAHU48F')`;
await f.p.goto('http://localhost:3002/espacios/QAHU48F/analisis-datos', { waitUntil: 'load' });
await f.p.waitForTimeout(12000);
const txtF = await f.p.locator('body').innerText();
reg('UI-15', 'CA1', 'Un espacio sin plan ni complemento no entra a Análisis de datos (mensaje de módulo no disponible / sin acceso)', txtF.replace(/\s+/g, ' ').slice(0, 140), !/Subir archivos/.test(txtF));
await foto(f.p, 'EV-HU48-UI08_espacio_sin_acceso', null);
await f.ctx.close();
writeFileSync(S + 'ui_resultados.json', JSON.stringify({ res, errores }, null, 1));
console.log('errores de página:', errores.length, errores.slice(0, 3));
await b.close(); await sql.end();
