import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { CLAVE, S } from './lib.mjs';
const require = createRequire('C:/Proyectos/CERVEMANT/apps/client/package.json');
const { chromium } = require('@playwright/test');
const res = [];
const reg = (id, ca, prueba, obt, ok) => { res.push({ id, ca, prueba, obtenido: String(obt).replace(/\s+/g, ' ').slice(0, 360), ok: !!ok }); console.log((ok ? 'OK   ' : 'FALLA') + ' ' + id + ' ' + prueba.slice(0, 100) + ' :: ' + String(obt).replace(/\s+/g, ' ').slice(0, 320)); };
const paso = async (id, ca, prueba, fn) => { try { const [obt, ok] = await fn(); reg(id, ca, prueba, obt, ok); } catch (e) { reg(id, ca, prueba, 'ERROR DE LA PRUEBA: ' + String(e.message).split('\n')[0], false); } };
const VAC = 'http://localhost:3002/espacios/QAHU06I/analisis-datos';
const b = await chromium.launch({ channel: 'msedge' });
const errs = [];
const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'es-PE', timezoneId: 'America/Lima', acceptDownloads: true });
const q = await ctx.newPage(); q.on('pageerror', (e) => errs.push(e.message));
await q.goto('http://localhost:3002/login'); await q.fill('input[type="email"]', 'admin.qahu06i@qa-hu06.example.com'); await q.fill('input[type="password"]', CLAVE); await q.keyboard.press('Enter');
await q.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 90000 }).catch(() => {});
const foto = (n, full = false) => q.screenshot({ path: S + `capturas/${n}.png`, fullPage: full });
const txt = async () => (await q.locator('main').innerText()).replace(/\s+/g, ' ');
const abrir = async () => { await q.goto(VAC + '/importar', { waitUntil: 'load' }); await q.getByRole('heading', { name: 'Análisis de gases' }).waitFor({ timeout: 120000 }); await q.waitForTimeout(4000); };
const marca = async (i) => { await q.getByRole('radio').nth(i).click(); await q.waitForTimeout(1200); };
const subir = async (ruta) => { await q.locator('input[type=file]').first().setInputFiles(ruta); await q.waitForTimeout(1500); };
const lote = () => q.getByRole('button', { name: 'Importar lote' });
const resultado = async () => { const t = await txt(); return (t.match(/3 · RESULTADO DEL LOTE(.*?)4 · COBERTURA/i) ?? ['', ''])[1].trim(); };
const nArchivos = async () => { const t = await txt(); return Number((t.match(/(\d+) archivos?\s*·\s*[\d,.]+ lecturas/i) ?? [0, 0])[1]); };
// sube el archivo, pasa por «Identifica los detectores» (si aparece) y envía el lote
async function importar(ruta, serie) {
  await subir(ruta);
  if (await lote().isDisabled()) return { deshabilitado: true };
  await lote().click(); await q.waitForTimeout(2000);
  if (await q.getByText('Identifica los detectores').count()) {
    await q.locator('select').first().selectOption('nuevo'); await q.waitForTimeout(800);
    await q.locator('main input[type=text], main input:not([type])').first().fill(serie);
    await lote().click();
  }
  await q.waitForTimeout(7000);
  return { deshabilitado: false };
}
const fs = await import('node:fs');
fs.writeFileSync(S + 'datos/notas.txt', 'esto no es un export');
fs.writeFileSync(S + 'datos/vacio.csv', '');
fs.writeFileSync(S + 'datos/sin_time.csv', 'Hora_x,H2S (ppm)\n19/11/2026 08:00:00,1\n19/11/2026 08:01:00,2\n');
fs.writeFileSync(S + 'datos/fechas_malas.csv', 'Time,H2S (ppm)\nayer,1\nhoy,2\n');


for (const [id, arch, desc] of [['IMP-06', 'vacio.csv', 'un CSV vacío'], ['IMP-07', 'sin_time.csv', 'un CSV cuya columna de fecha no se llama como las conocidas («Hora_x» en lugar de «Time»)']]) {
  await paso(id, 'CA2', `Importar ${desc}: se rechaza con un mensaje y no se importa nada`, async () => {
    await abrir(); const antes = await nArchivos(); await marca(1);
    const r0 = await importar(S + 'datos/' + arch, 'QA-HU06-Z' + id.slice(-1));
    const t = await txt(); await foto('EV-HU06-error-' + arch.replace(/\W/g, '_'));
    const msg = (t.match(/(El archivo original debe tener contenido|No se pudo|no tiene|Solo se aceptan|esperaba|Se espera|reconocibles)[^.]{0,170}\./i) ?? [''])[0];
    await abrir(); const despues = await nArchivos();
    return [`mensaje: «${msg}»; archivos importados antes/después: ${antes}/${despues}`, msg.length > 10 && antes === despues];
  });
}
// módulo apagado: un espacio sin gases visto como owner
const o = await ctx.newPage();
await paso('NAV-07', 'CA1', 'Un espacio que no tiene el módulo de gases no ofrece la pantalla (ruta no disponible), y el menú lateral no lo lista', async () => {
  await o.goto('http://localhost:3002/login'); await o.fill('input[type="email"]', 'owner@sigma.pe'); await o.fill('input[type="password"]', CLAVE); await o.keyboard.press('Enter');
  await o.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 90000 }).catch(() => {});
  const cod = (await (await import('./lib.mjs')).bd()`SELECT codigo FROM programas WHERE codigo LIKE 'QAHU2%' ORDER BY codigo LIMIT 1`)[0].codigo;
  const r = await o.goto(`http://localhost:3002/espacios/${cod}/analisis-datos`, { waitUntil: 'load' }); await o.waitForTimeout(6000);
  const t = (await o.locator('body').innerText()).replace(/\s+/g, ' ');
  await o.screenshot({ path: S + 'capturas/EV-HU06-modulo-apagado.png' });
  const menu = /Análisis de gases/.test(await o.locator('aside, nav').first().innerText().catch(() => ''));
  return [`${cod}: HTTP ${r.status()}; ${t.slice(0, 120)}; «Análisis de gases» en el menú: ${menu}`, !/Importar archivos de detectores|Veredicto por jornada/i.test(t)];
});
writeFileSync(S + 'ui06j_resultados.json', JSON.stringify(res, null, 1));
await b.close();
