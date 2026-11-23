// SIG-285 · QA HT-25 · pantalla en Edge (panel de módulos del espacio, menú y rutas según los flags).
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
import { CLAVE, bd, S, http, login } from './lib.mjs';
const require = createRequire('C:/Proyectos/CERVEMANT/apps/client/package.json');
const { chromium } = require('@playwright/test');
const sql = bd();
mkdirSync(S + 'capturas', { recursive: true });
const res = [];
const reg = (id, ca, prueba, obtenido, ok) => { res.push({ id, ca, prueba, obtenido: String(obtenido).replace(/\s+/g, ' ').slice(0, 300), ok: !!ok }); console.log((ok ? 'OK   ' : 'FALLA') + ' ' + id + ' ' + prueba + ' :: ' + String(obtenido).replace(/\s+/g, ' ').slice(0, 200)); };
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
async function sesion(correo, clave = CLAVE) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'es-PE', timezoneId: 'America/Lima' });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errores.push(e.message));
  await p.goto('http://localhost:3002/login'); await p.fill('input[type="email"]', correo); await p.fill('input[type="password"]', clave); await p.keyboard.press('Enter');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 90000 }).catch(() => {});
  return { p, ctx };
}
const o = await login('owner@sigma.pe');
await http(o, 'PUT', '/configuracion-espacio/QAHT25/modulos', { activos: ['inicio', 'personal', 'subproyectos', 'equipos'] });
await http(o, 'PUT', '/configuracion-espacio/QAHT25/roles-modulos', { asignaciones: [{ rol: 'supervisor', modulo: 'personal', visible: true }] });
const enBd = async () => (await sql`SELECT array_agg(pm.modulo_clave ORDER BY pm.modulo_clave) a FROM programa_modulos pm JOIN programas p ON p.id=pm.programa_id WHERE p.codigo='QAHT25' AND pm.activo`)[0].a ?? [];
const adm = await sesion('admin.qaht25@qa-ht25.example.com');
const p = adm.p;
await p.goto('http://localhost:3002/espacios/QAHT25/admin/detalles', { waitUntil: 'load' });
const activos = p.locator('xpath=//h3[normalize-space()="Módulos Activos"]/ancestor::*[contains(@class,"glass") or self::section or self::div][1]');
await p.getByRole('heading', { name: 'Módulos Activos' }).waitFor({ timeout: 90000 });
await p.waitForTimeout(2500);
const chips = async () => (await p.locator('xpath=//h3[normalize-space()="Módulos Activos"]/ancestor::div[contains(@class,"glass") or contains(@class,"Glass")][1]').first().innerText().catch(async () => await p.locator('main').innerText())).replace(/\s+/g, ' ');
const t0 = await chips();
reg('UI-01', 'CA2', 'En Detalles del espacio, «Módulos Activos» muestra los módulos configurados (Inicio, Subproyectos, Personal y Equipos); Inicio es base y no se puede quitar', t0.slice(0, 200), /Inicio/.test(t0) && /Personal/.test(t0) && /Equipos/.test(t0) && (await p.getByLabel('Quitar Inicio del proyecto').count()) === 0 && (await p.getByLabel('Quitar Equipos del proyecto').count()) === 1);
await foto(p, 'EV-HT25-UI01_modulos_activos', 'xpath=//h3[normalize-space()="Módulos Activos"]/ancestor::*[self::section or self::div][2]', 16).catch(() => foto(p, 'EV-HT25-UI01_modulos_activos', null));
// quitar Equipos desde el panel
await p.getByLabel('Quitar Equipos del proyecto').click();
await p.getByLabel('Quitar Equipos del proyecto').waitFor({ state: 'detached', timeout: 20000 });
const bd1 = await enBd();
reg('UI-02', 'CA2', 'Quitar «Equipos» desde el panel lo apaga: desaparece de los módulos activos y queda guardado en la base', `base: ${bd1.join(',')}`, !bd1.includes('equipos') && bd1.includes('personal'));
const api1 = await http(adm.p ? await login('admin.qaht25@qa-ht25.example.com') : null, 'GET', '/equipos');
reg('UI-03', 'CA1', 'Al instante el API del módulo apagado responde 403 (GET /equipos) sin reiniciar ni desplegar', `status ${api1.status}`, api1.status === 403);
// agregar Equipos de nuevo
await p.getByText('Módulos para agregar al proyecto').scrollIntoViewIfNeeded();
await p.locator('button[aria-pressed]').filter({ hasText: 'Equipos' }).first().click();
await p.getByRole('button', { name: 'Agregar Equipos' }).click();
await p.getByLabel('Quitar Equipos del proyecto').waitFor({ timeout: 20000 });
const bd2 = await enBd();
reg('UI-04', 'CA2', 'Elegir «Equipos» en «Módulos para agregar» y pulsar «Agregar Equipos» lo enciende y queda guardado', `base: ${bd2.join(',')}`, bd2.includes('equipos'));
const api2 = await http(await login('admin.qaht25@qa-ht25.example.com'), 'GET', '/equipos');
reg('UI-05', 'CA1', 'Encendido, el mismo endpoint deja de dar 403 (GET /equipos → ' + api2.status + ') sin reiniciar', `status ${api2.status}`, api2.status !== 403);
// dependencias
await p.locator('button[aria-pressed]').filter({ hasText: 'Cronograma' }).first().click();
await p.getByRole('button', { name: 'Agregar Cronograma' }).click();
await p.getByLabel('Quitar Cronograma del proyecto').waitFor({ timeout: 20000 });
await p.getByLabel('Quitar Personal del proyecto').click();
await p.getByText(/No se puede apagar «Personal»/).waitFor({ timeout: 20000 });
const msg = await p.getByText(/No se puede apagar «Personal»/).first().innerText();
reg('UI-06', 'CA2', 'No deja quitar «Personal» mientras Cronograma lo necesita: avisa «No se puede apagar «Personal»: lo necesitan Cronograma» y el módulo se queda', msg, /lo necesitan Cronograma/.test(msg) && (await enBd()).includes('personal'));
await p.screenshot({ path: S + 'capturas/EV-HT25-UI02_dependencia.png' });
// menú operativo
await p.goto('http://localhost:3002/espacios/QAHT25/inicio', { waitUntil: 'load' });
await p.waitForTimeout(6000);
const menu1 = (await p.locator('body').innerText()).replace(/\s+/g, ' ');
reg('UI-07', 'CA1', 'El menú del espacio ofrece solo los módulos encendidos (Personal, Equipos y Cronograma) y no «Fichas de campo» ni «Informes»', menu1.slice(0, 220), /Personal/.test(menu1) && /Equipos/.test(menu1) && /Cronograma/.test(menu1) && !/Fichas de campo|Informes|Análisis de gases/.test(menu1));
await p.screenshot({ path: S + 'capturas/EV-HT25-UI03_menu_con_cronograma.png' });
// quitar Cronograma y ver que el menú cambia sin recompilar
await p.goto('http://localhost:3002/espacios/QAHT25/admin/detalles', { waitUntil: 'load' });
await p.getByLabel('Quitar Cronograma del proyecto').waitFor({ timeout: 60000 });
await p.getByLabel('Quitar Cronograma del proyecto').click();
await p.getByLabel('Quitar Cronograma del proyecto').waitFor({ state: 'detached', timeout: 20000 });
await p.goto('http://localhost:3002/espacios/QAHT25/inicio', { waitUntil: 'load' });
await p.waitForTimeout(5000);
const menu2 = (await p.locator('body').innerText()).replace(/\s+/g, ' ');
reg('UI-08', 'CA3', 'Tras quitar Cronograma desde el panel, el menú ya no lo muestra (sin reiniciar ni volver a compilar el frontend)', menu2.slice(0, 200), !/Cronograma/.test(menu2) && /Personal/.test(menu2));
await p.screenshot({ path: S + 'capturas/EV-HT25-UI04_menu_sin_cronograma.png' });
await p.goto('http://localhost:3002/espacios/QAHT25/cronograma', { waitUntil: 'load' }); await p.waitForTimeout(4000);
const t404 = (await p.locator('body').innerText()).replace(/\s+/g, ' ');
reg('UI-09', 'CA1', 'Abrir a mano la dirección del módulo apagado (/cronograma) muestra «Página no disponible» (404)', t404.slice(0, 140), /404/.test(t404) && /no disponible/i.test(t404));
await foto(p, 'EV-HT25-UI05_ruta_apagada_404', null);
// supervisor: no configura y no ve el módulo oculto
await http(o, 'PUT', '/configuracion-espacio/QAHT25/roles-modulos', { asignaciones: [{ rol: 'supervisor', modulo: 'personal', visible: false }] });
const sup = await sesion('sup.qaht25@qa-ht25.example.com');
await sup.p.goto('http://localhost:3002/espacios/QAHT25/admin/detalles', { waitUntil: 'load' }); await sup.p.waitForTimeout(7000);
const tSup = (await sup.p.locator('body').innerText()).replace(/\s+/g, ' ');
reg('UI-10', 'CA2', 'El supervisor no puede configurar módulos (el panel de Detalles no se abre para su rol)', tSup.slice(0, 100), !/Módulos Activos/.test(tSup));
await sup.p.goto('http://localhost:3002/espacios/QAHT25/inicio', { waitUntil: 'load' }); await sup.p.waitForTimeout(6000);
const mSup = (await sup.p.locator('body').innerText()).replace(/\s+/g, ' ');
reg('UI-11', 'CA1', 'A un rol al que se le oculta «Personal» ese módulo no le aparece en el menú', mSup.slice(0, 200), !/Personal/.test(mSup));
await http(o, 'PUT', '/configuracion-espacio/QAHT25/roles-modulos', { asignaciones: [{ rol: 'supervisor', modulo: 'personal', visible: true }] });
writeFileSync(S + 'ui_resultados.json', JSON.stringify({ res, errores }, null, 1));
console.log('errores de página:', errores.length, errores.slice(0, 3));
await b.close(); await sql.end();
