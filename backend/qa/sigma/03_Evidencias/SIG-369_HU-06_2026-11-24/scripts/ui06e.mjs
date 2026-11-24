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
fs.writeFileSync(S + 'datos/sin_time.csv', 'Fecha,H2S (ppm)\n19/11/2026 08:00:00,1\n19/11/2026 08:01:00,2\n');
fs.writeFileSync(S + 'datos/fechas_malas.csv', 'Time,H2S (ppm)\nayer,1\nhoy,2\n');

await abrir(); await marca(1);
await paso('IMP-02', 'CA2', 'Con la marca Crowcon el bloque «2 · Archivos» pide el export esperado (CSV, una columna por gas, el nombre da el equipo) y «Importar lote» queda inactivo hasta adjuntarlo', async () => {
  const t = await txt(); const des = await lote().isDisabled();
  return [`pide: ${(t.match(/Export CSV[^.]*\./) ?? [''])[0]}; Importar lote deshabilitado=${des}; ${(t.match(/Falta: [^.]*\./) ?? [''])[0]}`, /Export CSV/.test(t) && des];
});
await paso('IMP-03', 'CA2', 'Importar un export válido de Crowcon: tras identificar el detector («Registrar detector por su serie»), el resultado del lote muestra el archivo y sus lecturas nuevas, y la cobertura se actualiza', async () => {
  await importar(S + 'datos/crowcon_I1.csv', 'QA-HU06-I1');
  const r = await resultado(); const t = await txt();
  await foto('EV-HU06-importar-resultado', true);
  const c = (t.match(/4 · COBERTURA DE EXPORTS(.*?)(ARCHIVOS IMPORTADOS|Formatos aceptados)/i) ?? ['', ''])[1].trim();
  return [`resultado: ${r.slice(0, 220)} | cobertura: ${c.slice(0, 170)}`, /crowcon_I1/.test(r) && /lectura/i.test(r) && /cubren todo|Lecturas/.test(c)];
});
await paso('IMP-04', 'CA2', 'El archivo importado aparece en «Archivos importados» con su rango y lecturas, y el Panel ya muestra datos (veredicto por jornada)', async () => {
  const t = await txt();
  const lista = (t.match(/ARCHIVOS IMPORTADOS(.*)/i) ?? ['', ''])[1].slice(0, 200);
  await q.locator('nav[aria-label="Pantallas del módulo de gases"] a', { hasText: 'Panel' }).click(); await q.waitForTimeout(8000);
  const tp = await txt(); await foto('EV-HU06-panel-tras-importar');
  return [`lista: ${lista}; Panel con veredicto: ${/VEREDICTO POR JORNADA/i.test(tp)}`, /crowcon_I1/.test(lista) && /VEREDICTO POR JORNADA/i.test(tp)];
});
// errores de formato
for (const [id, arch, desc] of [['IMP-05', 'notas.txt', 'un archivo de texto (.txt)'], ['IMP-06', 'vacio.csv', 'un CSV vacío'], ['IMP-07', 'sin_time.csv', 'un CSV sin la columna «Time»'], ['IMP-08', 'fechas_malas.csv', 'un CSV con fechas que no se leen']]) {
  await paso(id, 'CA2', `Importar ${desc}: se rechaza con un mensaje que dice qué se esperaba y no se importa nada`, async () => {
    await abrir(); const antes = await nArchivos(); await marca(1);
    const r0 = await importar(S + 'datos/' + arch, 'QA-HU06-X' + id.slice(-1));
    const t = await txt(); await foto('EV-HU06-error-' + arch.replace(/\W/g, '_'));
    const rr = await resultado();
    const msg = (t.match(/(No se pudo|no tiene|Solo se aceptan|esperaba|Se espera|no es un|inv[aá]lid|rechaz|Error|reconocibles)[^.]{0,170}\./i) ?? [''])[0];
    await abrir(); const despues = await nArchivos();
    return [`botón deshabilitado=${r0.deshabilitado}; mensaje: «${msg}»; resultado: ${rr.slice(0, 120)}; archivos importados antes/después: ${antes}/${despues}`, (r0.deshabilitado || msg.length > 10) && antes === despues];
  });
}
await abrir(); await marca(0);
await paso('IMP-09', 'CA2', 'Con la marca Blackline la pantalla lista los 5 archivos (3 obligatorios y 2 opcionales) y no deja importar mientras falten los obligatorios', async () => {
  const t = await txt();
  const obli = (t.match(/OBLIGATORIO/g) ?? []).length, opc = (t.match(/OPCIONAL/g) ?? []).length;
  await foto('EV-HU06-blackline-paso2');
  return [`obligatorios=${obli}, opcionales=${opc}; Importar lote deshabilitado=${await lote().isDisabled()}; ${(t.match(/Falta[^.]*\./) ?? [''])[0]}`, obli === 3 && opc === 2 && (await lote().isDisabled())];
});
await paso('IMP-10', 'CA2', '«cambiar» (marca) vuelve al paso 1 con las 3 marcas', async () => {
  await q.getByRole('button', { name: /cambiar/i }).first().click(); await q.waitForTimeout(1000);
  return [`marcas visibles: ${await q.getByRole('radio').count()}`, (await q.getByRole('radio').count()) === 3];
});
await abrir();
await paso('IMP-11', 'CA2', 'Quitar un archivo importado pide confirmación y, al confirmar, el módulo vuelve al estado vacío', async () => {
  await q.getByRole('button', { name: /Quitar/ }).first().click(); await q.waitForTimeout(1500);
  const dlg = await q.getByRole('dialog').count();
  const tDlg = dlg ? (await q.getByRole('dialog').innerText()).replace(/\s+/g, ' ').slice(0, 220) : '';
  await foto('EV-HU06-quitar-confirmacion');
  if (dlg) await q.getByRole('dialog').getByRole('button').last().click(); await q.waitForTimeout(6000);
  await q.locator('nav[aria-label="Pantallas del módulo de gases"] a', { hasText: 'Panel' }).click(); await q.waitForTimeout(5000);
  const tp = await txt();
  return [`confirmación: ${tDlg || '(sin diálogo)'}; Panel: ${tp.slice(tp.indexOf('Configuración') + 13, tp.indexOf('Configuración') + 90)}`, dlg > 0 && /Aún no hay lecturas|No hay lecturas/.test(tp)];
});
reg('ERR-03', 'General', 'Sin errores de JavaScript durante la importación', `${errs.length} errores ${errs.slice(0, 2).join(' ; ')}`, errs.length === 0);
writeFileSync(S + 'ui06e_resultados.json', JSON.stringify(res, null, 1));
await b.close();
