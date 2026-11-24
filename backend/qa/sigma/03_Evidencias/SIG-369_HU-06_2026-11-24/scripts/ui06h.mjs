import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { CLAVE, S } from './lib.mjs';
const require = createRequire('C:/Proyectos/CERVEMANT/apps/client/package.json');
const { chromium } = require('@playwright/test');
const res = [];
const reg = (id, ca, prueba, obt, ok) => { res.push({ id, ca, prueba, obtenido: String(obt).replace(/\s+/g, ' ').slice(0, 360), ok: !!ok }); console.log((ok ? 'OK   ' : 'FALLA') + ' ' + id + ' ' + prueba.slice(0, 90) + ' :: ' + String(obt).replace(/\s+/g, ' ').slice(0, 300)); };
const paso = async (id, ca, prueba, fn) => { try { const [obt, ok] = await fn(); reg(id, ca, prueba, obt, ok); } catch (e) { reg(id, ca, prueba, 'ERROR DE LA PRUEBA: ' + String(e.message).split('\n')[0], false); } };
const VAC = 'http://localhost:3002/espacios/QAHU06I/analisis-datos';
const b = await chromium.launch({ channel: 'msedge' });
const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'es-PE', timezoneId: 'America/Lima' });
const q = await ctx.newPage();
await q.goto('http://localhost:3002/login'); await q.fill('input[type="email"]', 'admin.qahu06i@qa-hu06.example.com'); await q.fill('input[type="password"]', CLAVE); await q.keyboard.press('Enter');
await q.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 90000 }).catch(() => {});
const foto = (n, full = false) => q.screenshot({ path: S + `capturas/${n}.png`, fullPage: full });
const txt = async () => (await q.locator('main').innerText()).replace(/\s+/g, ' ');
const abrir = async (r = '/importar') => { await q.goto(VAC + r, { waitUntil: 'load' }); await q.getByRole('heading', { name: 'Análisis de gases' }).waitFor({ timeout: 120000 }); await q.waitForTimeout(4500); };
await abrir();
await paso('IMP-04', 'CA2', 'El archivo importado aparece en «Archivos importados» con su rango y lecturas, y el Panel ya muestra datos (veredicto por jornada)', async () => {
  const t = await txt();
  const lista = (t.match(/ARCHIVOS IMPORTADOS(.*)/i) ?? ['', ''])[1].slice(0, 230);
  await abrir(''); await q.waitForTimeout(3000);
  const tp = await txt(); await foto('EV-HU06-panel-tras-importar');
  return [`lista: ${lista}; Panel con veredicto: ${/VEREDICTO POR JORNADA/i.test(tp)}`, /crowcon_I1/.test(lista) && /VEREDICTO POR JORNADA/i.test(tp)];
});
await abrir();
await q.getByRole('radio').nth(0).click(); await q.waitForTimeout(1200);
console.log('botones cambiar:', await q.getByRole('button', { name: /cambiar/i }).allInnerTexts(), '| enlaces cambiar:', await q.getByText('cambiar').count());
await paso('IMP-10', 'CA2', '«cambiar» (la marca) vuelve al paso 1 con las 3 marcas', async () => {
  await q.getByText('cambiar', { exact: true }).first().click(); await q.waitForTimeout(1200);
  await foto('EV-HU06-cambiar-marca');
  return [`marcas visibles: ${await q.getByRole('radio').count()}; texto: ${(await txt()).slice(180, 330)}`, (await q.getByRole('radio').count()) === 3];
});
await abrir();
await paso('IMP-11', 'CA2', 'Quitar un archivo importado pide confirmación y, al confirmar, desaparece de la lista y del Panel', async () => {
  const antes = (await txt()).match(/(\d+) archivos?\s*·\s*([\d,.]+) lecturas/i)?.slice(1).join(' / ');
  await q.getByRole('button', { name: /Quitar/ }).last().click({ timeout: 15000 }); await q.waitForTimeout(1500);
  const dlg = await q.getByRole('dialog').count();
  const tDlg = dlg ? (await q.getByRole('dialog').innerText()).replace(/\s+/g, ' ').slice(0, 260) : '(sin diálogo) ' + (await txt()).slice(0, 80);
  await foto('EV-HU06-quitar-confirmacion');
  if (dlg) { await q.getByRole('dialog').getByRole('button').last().click(); await q.waitForTimeout(5000); }
  await abrir();
  const despues = (await txt()).match(/(\d+) archivos?\s*·\s*([\d,.]+) lecturas/i)?.slice(1).join(' / ') ?? 'sin archivos';
  return [`confirmación: ${tDlg}; antes ${antes} → después ${despues}`, dlg > 0 && antes !== despues];
});
await paso('IMP-12', 'CA2', '«Limpiar todo» quita todos los archivos pidiendo confirmación y el módulo vuelve al estado vacío (Panel sin datos)', async () => {
  await abrir();
  const hay = await q.getByRole('button', { name: /Limpiar todo/ }).count();
  if (hay) { await q.getByRole('button', { name: /Limpiar todo/ }).click(); await q.waitForTimeout(1500); const dlg = await q.getByRole('dialog').count(); if (dlg) { console.log('DIÁLOGO LIMPIAR:', (await q.getByRole('dialog').innerText()).replace(/\s+/g, ' ').slice(0, 260)); await q.getByRole('dialog').getByRole('button').last().click(); await q.waitForTimeout(5000); } }
  await abrir('');
  const tp = await txt(); await foto('EV-HU06-panel-vacio-tras-limpiar');
  return [`Panel: ${tp.slice(tp.indexOf('Configuración') + 13, tp.indexOf('Configuración') + 100)}`, /Aún no hay lecturas|No hay lecturas/.test(tp)];
});
writeFileSync(S + 'ui06h_resultados.json', JSON.stringify(res, null, 1));
await b.close();
