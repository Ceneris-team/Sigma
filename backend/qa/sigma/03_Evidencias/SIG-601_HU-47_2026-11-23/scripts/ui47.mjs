// SIG-601 · QA HU-47 · pantalla en Edge (exportar, solicitar la baja, certificado).
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { login, http, bd, CLAVE, progs, S, sondear, espera } from './lib.mjs';
const require = createRequire('C:/Proyectos/CERVEMANT/apps/client/package.json');
const { chromium } = require('@playwright/test');
const sql = bd();
mkdirSync(S + 'capturas', { recursive: true });
const res = [];
const reg = (id, ca, prueba, esperado, obtenido, ok) => { res.push({ id, ca, prueba, esperado, obtenido: String(obtenido).replace(/\s+/g, ' ').slice(0, 260), ok: !!ok }); console.log((ok ? 'OK   ' : 'FALLA') + ' ' + id + ' ' + prueba + ' :: ' + String(obtenido).replace(/\s+/g, ' ').slice(0, 160)); };
async function foto(pg, nombre, loc) {
  const c = await pg.context().newCDPSession(pg);
  if (loc) { await loc.scrollIntoViewIfNeeded(); await pg.waitForTimeout(300); }
  const calc = (el) => { const base = el ?? document.querySelector("main section") ?? document.body; const q = base.closest(".max-w-xl") ?? base; const b = q.getBoundingClientRect(); return { x: Math.max(0, b.left - 16), y: Math.max(0, b.top + window.scrollY - 16), width: Math.min(b.width + 32, 1440), height: b.height + 32 }; };
  const r = loc ? await loc.evaluate(calc) : await pg.evaluate(calc, null);
  const { data } = await c.send('Page.captureScreenshot', { format: 'png', clip: { ...r, scale: 1 }, captureBeyondViewport: true });
  writeFileSync(S + 'capturas/' + nombre + '.png', Buffer.from(data, 'base64'));
}
// organización F para la prueba en pantalla
const o = await login('owner@sigma.pe');
let [pF] = await sql`SELECT id FROM programas WHERE codigo='QAHU47I'`;
if (!pF) {
  const r = await http(o, 'POST', '/programas', { nombre: 'QA Baja I', codigo: 'QAHU47I' }); pF = { id: r.datos.id };
  await http(o, 'POST', '/usuarios', { nombres: 'QA adminI', apellidos: 'HU47', email: 'admini@qa-hu47.example.com', contrasena: CLAVE, rol: 'administrador', programa: 'QAHU47I' });
  const [c] = await sql`INSERT INTO clientes(razon_social,programa_id,tenant_id) VALUES ('Cliente I',${pF.id},${pF.id}) RETURNING id`; void c;
  await http(o, 'POST', '/usuarios', { nombres: 'QA supI', apellidos: 'HU47', email: 'supi@qa-hu47.example.com', contrasena: CLAVE, rol: 'supervisor', programa: 'QAHU47I' });
}
const F = pF.id;
const b = await chromium.launch({ channel: 'msedge' });
const errores = [];
async function sesion(correo) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'es-PE', timezoneId: 'America/Lima', acceptDownloads: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errores.push(e.message));
  await p.goto('http://localhost:3002/login'); await p.fill('input[type="email"]', correo); await p.fill('input[type="password"]', CLAVE); await p.keyboard.press('Enter');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60000 }).catch(() => {});
  return { p, ctx };
}
const RUTA = 'http://localhost:3002/espacios/QAHU47I/admin/configuracion';

// supervisor: no ve el panel
const sup = await sesion('supi@qa-hu47.example.com');
await sup.p.goto(RUTA, { waitUntil: 'load' }); await sup.p.waitForTimeout(6000);
const txtSup = await sup.p.locator('body').innerText();
reg('UI-01', 'CA1', 'El supervisor no ve el panel de exportación ni de baja', 'sin «Exportar datos de la organización»', txtSup.slice(0, 80), !/Exportar datos de la organización|Dar de baja/.test(txtSup));
await sup.ctx.close();

const a = await sesion('admini@qa-hu47.example.com');
await a.p.goto(RUTA, { waitUntil: 'load' });
const h = a.p.getByRole('heading', { name: 'Exportar datos de la organización' });
await h.waitFor({ timeout: 90000 });
reg('UI-02', 'CA1', 'El administrador ve el panel «Exportar datos de la organización» y «Dar de baja la organización»', 'ambos encabezados', 'visibles', await a.p.getByRole('heading', { name: 'Dar de baja la organización' }).isVisible());
const aviso = await a.p.getByText('Genera y descarga el ZIP antes de solicitar la baja.').waitFor({ timeout: 30000 }).then(() => true).catch(() => false);
reg('UI-03', 'CA2', 'Sin exportación previa no se ofrece la baja (aviso «Genera y descarga el ZIP antes…»)', 'aviso visible y sin botón «Solicitar baja»', aviso, aviso && (await a.p.getByRole('button', { name: 'Solicitar baja' }).count()) === 0);
await foto(a.p, 'EV-HU47-UI01_panel_inicial', h, 520, 40);
await a.p.getByRole('button', { name: 'Solicitar exportación' }).click();
await a.p.getByText('El ZIP está listo para descargar.').waitFor({ timeout: 60000 });
const estadoTxt = await a.p.locator('[role=status]').first().innerText();
reg('UI-04', 'CA1', 'La exportación se solicita y termina: «El ZIP está listo para descargar» y fecha «Disponible hasta»', 'mensaje y vigencia', estadoTxt, /listo/.test(estadoTxt) && /Disponible hasta/.test(estadoTxt));
await foto(a.p, 'EV-HU47-UI02_zip_listo', h, 520, 40);
const [dl] = await Promise.all([a.p.waitForEvent('download', { timeout: 30000 }), a.p.getByRole('link', { name: 'Descargar ZIP' }).click()]);
const ruta = S + 'zip/ui_descarga.zip'; mkdirSync(S + 'zip', { recursive: true }); await dl.saveAs(ruta);
const bytes = readFileSync(ruta);
reg('UI-05', 'CA1', 'El enlace «Descargar ZIP» baja un ZIP válido desde el navegador', 'archivo .zip (PK) con tamaño > 0', `${dl.suggestedFilename()} · ${bytes.length} B · ${bytes.subarray(0, 2).toString()}`, bytes.subarray(0, 2).toString() === 'PK' && bytes.length > 500);
// baja: casilla obligatoria
const btnBaja = a.p.getByRole('button', { name: 'Solicitar baja' });
await btnBaja.scrollIntoViewIfNeeded();
const deshab = await btnBaja.isDisabled();
reg('UI-06', 'CA2', 'El botón «Solicitar baja» está desactivado hasta marcar la confirmación', 'desactivado', deshab, deshab);
await a.p.getByRole('checkbox', { name: /Solicito la baja/ }).check();
reg('UI-07', 'CA2', 'Al marcar la casilla se activa el botón', 'activo', await btnBaja.isEnabled(), await btnBaja.isEnabled());
await foto(a.p, 'EV-HU47-UI03_confirmar_baja', a.p.getByRole('heading', { name: 'Dar de baja la organización' }), 420, 20);
await btnBaja.click();
await a.p.getByText(/Baja solicitada\. El borrado podrá empezar a partir del/).waitFor({ timeout: 30000 });
const msg = await a.p.locator('section [role=status]').first().innerText();
reg('UI-08', 'CA2', 'Tras solicitar la baja se informa la fecha desde la cual puede empezar el borrado', 'mensaje con fecha', msg, /Baja solicitada/.test(msg) && /\d{1,2}\/\d{1,2}\/\d{4}/.test(msg));
const enlace = a.p.getByRole('link', { name: 'Abrir enlace del certificado' });
const href = await enlace.getAttribute('href');
reg('UI-09', 'CA3', 'Se muestra el enlace privado del certificado (con la credencial en el fragmento #)', '/certificado-eliminacion#<64 hex>', href.slice(0, 40) + '…', /^\/certificado-eliminacion#[a-f0-9]{64}$/.test(href));
await foto(a.p, 'EV-HU47-UI04_baja_solicitada', a.p.getByRole('heading', { name: 'Dar de baja la organización' }), 420, 20);
await a.p.reload({ waitUntil: 'load' });
await a.p.getByText(/Baja solicitada\. El borrado podrá empezar a partir del/).waitFor({ timeout: 60000 });
reg('UI-10', 'CA2', 'Al recargar la página el estado de la baja persiste', 'sigue «Baja solicitada»', 'persistente', true);
const sinBoton = (await a.p.getByRole('button', { name: 'Solicitar baja' }).count()) === 0;
reg('UI-11', 'CA2', 'Con la baja solicitada ya no se ofrece pedirla de nuevo', 'sin botón', sinBoton, sinBoton);

// certificado: sin sesión, pendiente
const anon = await b.newContext({ viewport: { width: 1280, height: 900 }, locale: 'es-PE', acceptDownloads: true });
const c = await anon.newPage();
c.on('pageerror', (e) => errores.push(e.message));
await c.goto('http://localhost:3002' + href, { waitUntil: 'load' });
await c.getByText(/El certificado estará disponible cuando termine el borrado verificable/).waitFor({ timeout: 60000 });
reg('UI-12', 'CA3', 'La página pública del certificado (sin sesión) indica que está pendiente', 'mensaje «estará disponible cuando termine el borrado»', 'pendiente', true);
await foto(c, 'EV-HU47-UI05_certificado_pendiente', null, 420, 0);
const sinFrag = await anon.newPage(); await sinFrag.goto('http://localhost:3002/certificado-eliminacion', { waitUntil: 'load' });
await sinFrag.locator('main [role=alert]').waitFor({ timeout: 30000 });
reg('UI-13', 'CA3', 'Sin la credencial en el enlace se pide abrir el enlace privado', 'mensaje de ayuda', await sinFrag.locator('main [role=alert]').innerText(), /Abre el enlace privado/.test(await sinFrag.locator('main [role=alert]').innerText()));
const malo = await anon.newPage(); await malo.goto('http://localhost:3002/certificado-eliminacion#' + 'c'.repeat(64), { waitUntil: 'load' });
await malo.locator('main [role=alert]').waitFor({ timeout: 30000 });
reg('UI-14', 'CA3', 'Una credencial desconocida muestra «El enlace del certificado no es válido»', 'mensaje', await malo.locator('main [role=alert]').innerText(), /no es válido/.test(await malo.locator('main [role=alert]').innerText()));

// avanzamos el reloj y esperamos al procesador
await sql`UPDATE bajas_organizacion SET elegible_desde=clock_timestamp()-interval '1 minute', proxima_revision=clock_timestamp() WHERE organizacion_id=${F}`;
const fin = await sondear(async () => (await sql`SELECT estado FROM bajas_organizacion WHERE organizacion_id=${F}`)[0], (r) => r?.estado === 'verificada', 120, 1500);
reg('UI-15', 'CA2', 'Vencido el plazo, el procesador completa el borrado (estado verificada)', 'verificada', fin?.estado, fin?.estado === 'verificada');
await c.getByRole('button', { name: 'Volver a consultar' }).click();
await c.getByRole('heading', { name: 'Certificado de eliminación' }).waitFor();
await c.getByText('Descargar certificado firmado').waitFor({ timeout: 30000 });
const txt = await c.locator('main').innerText();
reg('UI-16', 'CA3', 'Con la baja verificada la página muestra folio, fecha y alcance y ofrece descargar el certificado firmado', 'Folio + Borrado verificado + botón', txt.replace(/\s+/g, ' ').slice(0, 200), /Folio/.test(txt) && /Borrado verificado/.test(txt));
await foto(c, 'EV-HU47-UI06_certificado_emitido', null, 560, 0);
const [dc] = await Promise.all([c.waitForEvent('download', { timeout: 30000 }), c.getByRole('button', { name: 'Descargar certificado firmado' }).click()]);
const rc = S + 'zip/certificado_ui.json'; await dc.saveAs(rc);
const docTxt = readFileSync(rc, 'utf8'); const doc = JSON.parse(docTxt);
reg('UI-17', 'CA3', 'La descarga entrega un JSON firmado (Ed25519) con el folio de la página', 'certificado-eliminacion-<folio>.json', dc.suggestedFilename(), doc.firma?.algoritmo === 'Ed25519' && dc.suggestedFilename().includes(doc.datos.folio));
await c.locator('#verificar-certificado').setInputFiles(rc);
await c.getByText('El archivo coincide con el certificado emitido por SIGMA.').waitFor({ timeout: 15000 });
reg('UI-18', 'CA3', 'Verificar el archivo descargado: «coincide con el certificado emitido»', 'coincide', 'coincide', true);
const alterado = S + 'zip/certificado_alterado.json'; writeFileSync(alterado, docTxt.replace('"proyectos"', '"proyectos "'));
await c.locator('#verificar-certificado').setInputFiles(alterado);
await c.getByText('El archivo difiere del certificado emitido por SIGMA.').waitFor({ timeout: 15000 });
reg('UI-19', 'CA3', 'Un archivo alterado se reporta como «difiere del certificado»', 'difiere', 'difiere', true);
await foto(c, 'EV-HU47-UI07_verificacion_alterado', null, 700, 0);
// tras la baja el administrador ya no entra
const a2 = await b.newContext(); const p2 = await a2.newPage();
await p2.goto('http://localhost:3002/login'); await p2.fill('input[type="email"]', 'admini@qa-hu47.example.com'); await p2.fill('input[type="password"]', CLAVE); await p2.keyboard.press('Enter');
await p2.waitForTimeout(6000);
reg('UI-20', 'CA2', 'Tras la baja el administrador eliminado ya no puede iniciar sesión (sigue en /login)', 'permanece en /login', new URL(p2.url()).pathname, new URL(p2.url()).pathname.startsWith('/login'));
// la sesión abierta previamente deja de servir
await a.p.goto(RUTA, { waitUntil: 'load' }); await a.p.waitForTimeout(6000);
reg('UI-21', 'CA2', 'La sesión que estaba abierta del administrador eliminado deja de funcionar', 'redirige a /login', new URL(a.p.url()).pathname, new URL(a.p.url()).pathname.startsWith('/login') || !(await a.p.getByRole('heading', { name: 'Exportar datos de la organización' }).isVisible().catch(() => false)));
// móvil
const m = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'es-PE' }); const mp = await m.newPage();
await mp.goto('http://localhost:3002' + href, { waitUntil: 'load' });
await mp.getByRole('heading', { name: 'Certificado de eliminación' }).waitFor({ timeout: 30000 });
const desborda = await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
reg('UI-22', 'CA3', 'La página del certificado se ve sin desbordar en móvil (390 px)', 'sin scroll horizontal', desborda ? 'desborda' : 'ok', !desborda);
await foto(mp, 'EV-HU47-UI08_certificado_movil', null, 700, 0);
writeFileSync(S + 'ui_resultados.json', JSON.stringify({ res, errores }, null, 1));
console.log('errores de página:', errores.length, errores.slice(0, 3));
await b.close(); await sql.end();
