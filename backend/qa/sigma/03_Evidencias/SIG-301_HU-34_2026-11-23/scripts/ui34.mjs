// SIG-301 · QA HU-34 · pantalla en Edge (norma por configuración, datos migrados visibles en Minsur, CV sin gases ni soloDemo).
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { PASS_MINSUR, CLAVE, bd, S, http, login } from './lib.mjs';
const require = createRequire('C:/Proyectos/CERVEMANT/apps/client/package.json');
const { chromium } = require('@playwright/test');
const sql = bd();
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
async function sesion(correo, clave) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'es-PE', timezoneId: 'America/Lima', acceptDownloads: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errores.push(e.message));
  await p.goto('http://localhost:3002/login'); await p.fill('input[type="email"]', correo); await p.fill('input[type="password"]', clave); await p.keyboard.press('Enter');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 90000 }).catch(() => {});
  return { p, ctx };
}
const NORMA = 'SSOst0026 6.1.5.A';
await sql`UPDATE programas SET norma_gases=${NORMA} WHERE codigo='MINSUR'`;
const normaBd = async () => (await sql`SELECT norma_gases n FROM programas WHERE codigo='MINSUR'`)[0].n;

// ───── CA-1: la norma se configura desde el panel del espacio ─────
const adm = await sesion('minsur.admin@local.test', PASS_MINSUR);
const p = adm.p;
await p.goto('http://localhost:3002/espacios/MINSUR/admin/detalles', { waitUntil: 'load' });
await p.getByRole('heading', { name: 'Norma de gases' }).waitFor({ timeout: 90000 });
await p.waitForFunction(() => (document.querySelector('select[aria-label="Norma de gases del programa"]')?.options.length ?? 0) > 1, null, { timeout: 60000 });
await p.waitForTimeout(800);
const sel = p.getByLabel('Norma de gases del programa');
const valor0 = await sel.inputValue();
const opciones = await sel.locator('option').allInnerTexts();
reg('UI-01', 'CA1', 'En Detalles del espacio de Minsur aparece la tarjeta «Norma de gases» con SSOst0026 seleccionada y la opción «Sin norma: los gases nacen sin límites»', `valor=${valor0}; opciones: ${opciones.join(' | ')}`, valor0 === NORMA && opciones.some((o) => /Sin norma/.test(o)));
await foto(p, 'EV-HU34-UI01_norma_de_gases', 'xpath=//h3[normalize-space()="Norma de gases"]/ancestor::*[contains(@class,"glass") or self::section or self::div][2]', 16).catch(() => foto(p, 'EV-HU34-UI01_norma_de_gases', null));
await sel.selectOption('');
await p.getByText('Los gases nuevos nacerán sin límites').waitFor({ timeout: 20000 });
reg('UI-02', 'CA1', 'Al elegir «Sin norma» se guarda y avisa «Los gases nuevos nacerán sin límites» (la base queda en null)', `aviso visible; base=${await normaBd()}`, (await normaBd()) === null);
await sel.selectOption(NORMA);
await p.getByText('Norma de gases guardada').waitFor({ timeout: 20000 });
reg('UI-03', 'CA1', 'Al volver a SSOst0026 se guarda y avisa «Norma de gases guardada» (la base queda con la norma)', `base=${await normaBd()}`, (await normaBd()) === NORMA);
await p.reload({ waitUntil: 'load' });
await p.getByRole('heading', { name: 'Norma de gases' }).waitFor({ timeout: 60000 });
reg('UI-04', 'CA1', 'Al recargar la página la norma elegida persiste', await p.getByLabel('Norma de gases del programa').inputValue(), (await p.getByLabel('Norma de gases del programa').inputValue()) === NORMA);
const sup = await sesion('minsur.higienista@local.test', PASS_MINSUR);
await sup.p.goto('http://localhost:3002/espacios/MINSUR/admin/detalles', { waitUntil: 'load' }); await sup.p.waitForTimeout(7000);
const txtSup = await sup.p.locator('body').innerText();
reg('UI-05', 'CA1', 'El supervisor no ve la tarjeta de norma (no administra el espacio)', txtSup.replace(/\s+/g, ' ').slice(0, 100), !/Norma de gases/.test(txtSup));
await sup.ctx.close();
const ow = await sesion('owner@sigma.pe', CLAVE);
await ow.p.goto('http://localhost:3002/espacios/SM/admin/detalles', { waitUntil: 'load' });
await ow.p.getByText(/Detalles del Proyecto/).waitFor({ timeout: 60000 }).catch(() => {});
await ow.p.waitForTimeout(3000);
const sm = await ow.p.locator('body').innerText();
reg('UI-06', 'CA1', 'Un espacio sin Análisis de gases (San Martín) no muestra la tarjeta «Norma de gases»', 'sin tarjeta', !/Norma de gases/.test(sm) && /Detalles del Proyecto/.test(sm));

// ───── CA-2: los datos de CV se ven en Minsur ─────
const m2 = await adm.ctx.newPage();
await m2.goto('http://localhost:3002/espacios/MINSUR/analisis-datos', { waitUntil: 'load' });
await m2.locator('select').first().waitFor({ timeout: 90000 });
const equipos = await m2.locator('select').first().locator('option').allInnerTexts();
const delCv = ['QA-HU34-001', 'QA-HU34-002', 'QA-HU34-004', 'QA-HU34-005'].filter((e) => equipos.some((x) => x.startsWith(e)));
reg('UI-07', 'CA2', 'En Análisis de gases de Minsur aparecen los 4 detectores que venían de CV (QA-HU34-001, 002, 004 y 005)', delCv.join(', '), delCv.length === 4);
await m2.locator('select').first().selectOption({ label: 'QA-HU34-002' }); await m2.waitForTimeout(1500);
const gs = m2.locator('select').nth(1); const op = await gs.locator('option').allInnerTexts(); await gs.selectOption({ label: op.find((o) => o.startsWith('O₂')) }); await m2.waitForTimeout(6000);
const tx = (await m2.locator('main').innerText()).replace(/\s+/g, ' ');
reg('UI-08', 'CA2', 'La serie de O₂ del detector QA-HU34-002 (que era de CV) se ve completa en Minsur con su gráfico y 13 lecturas', tx.slice(tx.search(/13 lecturas/), tx.search(/13 lecturas/) + 90), /13 lecturas/.test(tx));
await foto(m2, 'EV-HU34-UI02_serie_migrada_en_minsur', null);
await m2.goto('http://localhost:3002/espacios/MINSUR/analisis-datos/reportes', { waitUntil: 'load' });
await m2.waitForTimeout(9000);
const descargaDe = async (nombre) => {
  const boton = m2.getByRole('button', { name: new RegExp('Descargar original de ' + nombre.replace('.', '\.')) });
  if (!(await boton.count())) return { hay: false };
  const espera = m2.waitForEvent('download', { timeout: 12000 }).catch(() => null);
  await boton.first().click();
  const dl = await espera;
  if (!dl) { await m2.waitForTimeout(1500); const err = (await m2.getByText(/No hay archivo original disponible|No se pudo descargar/).first().innerText().catch(() => '')) || ''; return { hay: true, descargo: false, error: err }; }
  const ruta = S + 'original_descargado_' + nombre; await dl.saveAs(ruta);
  return { hay: true, descargo: true, md5: createHash('md5').update(readFileSync(ruta)).digest('hex') };
};
const propio = await descargaDe('QA_HU34_solo_minsur_h2s.csv');
reg('UI-09', 'CA2', 'Control: el original de un archivo propio de Minsur (QA_HU34_solo_minsur_h2s.csv) se descarga desde Reportes', JSON.stringify(propio), propio.descargo === true);
const migrado = await descargaDe('QA_HU34_solo_cv_o2.csv');
const md5cv = JSON.parse(readFileSync(S + 'migracion_antes.json', 'utf8')).originalesCv.find((x) => x.nombre_archivo === 'QA_HU34_solo_cv_o2.csv')?.m;
await foto(m2, 'EV-HU34-UI05_descarga_original_migrado_falla', null);
reg('DEF-HU34-02', 'CA2', 'DEFECTO: el original de un archivo migrado desde CV (QA_HU34_solo_cv_o2.csv) debería descargarse desde Minsur con su contenido de CV (MD5 ' + md5cv + ')', JSON.stringify(migrado), migrado.descargo === true && migrado.md5 === md5cv);
await foto(m2, 'EV-HU34-UI04_reportes_originales_migrados', null);

// ───── CA-4: Cerro Verde sin gases ni soloDemo ─────
await ow.p.goto('http://localhost:3002/espacios/CV/analisis-datos', { waitUntil: 'load' });
await ow.p.waitForTimeout(8000);
const t404 = (await ow.p.locator('body').innerText()).replace(/\s+/g, ' ');
reg('UI-10', 'CA4', '/espacios/CV/analisis-datos responde «Página no disponible» (404): CV ya no tiene el módulo de gases', t404.slice(0, 140), /404/.test(t404) && /no disponible/i.test(t404));
await foto(ow.p, 'EV-HU34-UI03_cv_analisis_datos_404', null);
await ow.p.goto('http://localhost:3002/espacios/CV/admin/detalles', { waitUntil: 'load' }); await ow.p.waitForTimeout(6000);
const lateralCv = (await ow.p.locator('body').innerText()).replace(/\s+/g, ' ');
reg('UI-11', 'CA4', 'Cerro Verde ya no tiene módulos activos (el menú lateral solo tiene Detalles, Usuarios, Notificaciones y Configuración) y no lleva marca «soloDemo»', lateralCv.slice(0, 200), /No hay módulos activos/.test(lateralCv) && !/soloDemo|solo demo/i.test(lateralCv));
const cvAdm = await sesion('admin.cv@qa-hu34.example.com', CLAVE);
await cvAdm.p.goto('http://localhost:3002/espacios/CV/analisis-datos', { waitUntil: 'load' }); await cvAdm.p.waitForTimeout(8000);
const tAdm = (await cvAdm.p.locator('body').innerText()).replace(/\s+/g, ' ');
reg('UI-12', 'CA4', 'El administrador de CV tampoco llega a Análisis de gases (404)', tAdm.slice(0, 120), /404|no disponible/i.test(tAdm));
const navCv = await http(await login('owner@sigma.pe'), 'GET', '/configuracion-espacio/CV/navegacion');
const navMn = await http(await login('minsur.admin@local.test', PASS_MINSUR), 'GET', '/configuracion-espacio/MINSUR/navegacion');
reg('UI-13', 'CA4', 'La navegación que entrega el servidor: Minsur incluye analisis_datos y CV no; ninguna lleva «soloDemo»', `CV: ${JSON.stringify(navCv.datos).includes('analisis_datos')}; Minsur: ${JSON.stringify(navMn.datos).includes('analisis_datos')}`, !JSON.stringify(navCv.datos).includes('analisis_datos') && JSON.stringify(navMn.datos).includes('analisis_datos') && !/soloDemo/i.test(JSON.stringify([navCv.datos, navMn.datos])));
writeFileSync(S + 'ui_resultados.json', JSON.stringify({ res, errores }, null, 1));
console.log('errores de página:', errores.length, errores.slice(0, 3));
await b.close(); await sql.end();
