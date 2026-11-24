// HU-04 · pantalla Importar con Hanwei (Edge).
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { CLAVE, S, login, http, bd, csvGas } from './lib.mjs';
const require = createRequire('C:/Proyectos/CERVEMANT/apps/client/package.json');
const { chromium } = require('@playwright/test');
const X = createRequire('C:/Proyectos/Sigma/backend/package.json')('xlsx');
mkdirSync(S + 'capturas', { recursive: true }); mkdirSync(S + 'datos', { recursive: true });
const sql = bd(); const o = await login('owner@sigma.pe'); const COD = 'QAHWU2';
if (!(await sql`SELECT 1 FROM programas WHERE codigo=${COD}`).length) {
  await http(o, 'POST', '/programas', { nombre: 'QA Hanwei UI', codigo: COD, presetFicha: 'sm' });
  const mods = (await sql`SELECT array_agg(pm.modulo_clave) a FROM programa_modulos pm JOIN programas p ON p.id=pm.programa_id WHERE p.codigo=${COD} AND pm.activo`)[0].a ?? [];
  await http(o, 'PUT', `/configuracion-espacio/${COD}/modulos`, { activos: [...new Set([...mods, 'analisis_datos'])] });
  await http(o, 'PATCH', `/configuracion-espacio/${COD}`, { normaGases: 'SSOst0026 6.1.5.A' });
  await http(o, 'POST', '/usuarios', { nombres: 'QA', apellidos: COD, email: 'admin.qahwu2@qa-hu04.example.com', contrasena: CLAVE, rol: 'administrador', programa: COD });
}
const xls = (filas) => { const w = X.utils.book_new(); X.utils.book_append_sheet(w, X.utils.aoa_to_sheet(filas), 'S'); return X.write(w, { type: 'buffer', bookType: 'biff8' }); };
writeFileSync(S + 'datos/otro.xls', xls([['Nombre', 'Cargo'], ['Ana', 'x']]));
writeFileSync(S + 'datos/crowcon.csv', csvGas('CO (ppm)', '28/10/2025', Array.from({ length: 60 }, (_, i) => [600 + i, 2])));
copyFileSync('C:/Users/ceneris/Downloads/s4.xls', S + 'datos/s4.xls');
const res = []; const reg = (id, ca, d, ob, ok) => { res.push({ id, ca, prueba: d, obtenido: String(ob).replace(/\s+/g, ' ').slice(0, 340), ok: !!ok }); console.log((ok ? 'OK   ' : 'FALLA') + ' ' + id + ' ' + d.slice(0, 95) + ' :: ' + String(ob).replace(/\s+/g, ' ').slice(0, 330)); };
const paso = async (id, ca, d, fn) => { try { const [ob, ok] = await fn(); reg(id, ca, d, ob, ok); } catch (e) { reg(id, ca, d, 'ERROR DE LA PRUEBA: ' + String(e.message).split('\n').slice(0, 2).join(' '), false); } };
const b = await chromium.launch({ channel: 'msedge' }); const errs = [];
const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'es-PE', timezoneId: 'America/Lima' });
const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
await p.goto('http://localhost:3002/login'); await p.fill('input[type="email"]', 'admin.qahwu2@qa-hu04.example.com'); await p.fill('input[type="password"]', CLAVE); await p.keyboard.press('Enter');
await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 120000 }).catch(() => {});
const BASE = `http://localhost:3002/espacios/${COD}/analisis-datos`;
const foto = (n, full = false) => p.screenshot({ path: S + `capturas/${n}.png`, fullPage: full });
const txt = async () => (await p.locator('main').innerText()).replace(/\s+/g, ' ');
const abrir = async (r = '/importar') => { await p.goto(BASE + r, { waitUntil: 'load' }); await p.getByRole('heading', { name: 'Análisis de gases' }).waitFor({ timeout: 120000 }); await p.waitForTimeout(5000); };
const marca = async (n) => { await p.getByRole('radio', { name: new RegExp(n) }).click(); await p.waitForTimeout(1200); };
const lote = () => p.getByRole('button', { name: 'Importar lote' });
const poner = async (f) => { await p.locator('input[type=file]').first().setInputFiles(S + 'datos/' + f); await p.waitForTimeout(6000); };

await abrir();
await paso('UI-01', 'CA-1', 'Hanwei ya se puede elegir en el selector de marca (antes «Próximamente», deshabilitado), con su extensión .xls', async () => {
  const r = p.getByRole('radio', { name: /Hanwei/ }); const t = (await r.innerText()).replace(/\s+/g, ' '); await foto('EV-HU04-UI01_marcas');
  return [`${t}; habilitado=${await r.isEnabled()}; marcas=${await p.getByRole('radio').count()}`, (await r.isEnabled()) && /\.xls/.test(t) && !/Próximamente/.test(t)];
});
await marca('Hanwei');
await paso('UI-02', 'CA-1', 'Con Hanwei se pide un solo archivo .xls y «Importar lote» espera a tenerlo', async () => { const t = await txt(); return [`${(t.match(/Registro XLS.{0,150}/) ?? [''])[0]}; acepta ${await p.locator('input[type=file]').first().getAttribute('accept')}; deshabilitado=${await lote().isDisabled()}`, /Registro XLS/.test(t) && (await p.locator('input[type=file]').first().getAttribute('accept')) === '.xls' && (await lote().isDisabled())]; });
await poner('otro.xls');
await paso('UI-03', 'CA-3', 'Un .xls que no es de Hanwei se rechaza antes de enviarlo y dice por qué', async () => { const t = await txt(); await foto('EV-HU04-UI03_no_reconocido'); const m = (t.match(/otro\.xls no se reconoce[^.]*\.[^.]*\./) ?? [''])[0]; return [m, /Channel, Gas, Unit, Alarm, Value y Date/.test(m) && (await lote().isDisabled())]; });
await poner('crowcon.csv');
await paso('UI-04', 'CA-3', 'Un archivo de otra marca se identifica como de esa marca', async () => { const t = await txt(); const m = (t.match(/crowcon\.csv es un export de[^.]*\./) ?? [''])[0]; return [m, /Crowcon, no de Hanwei/.test(m)]; });
await abrir(); await marca('Hanwei'); await poner('s4.xls');
await paso('UI-05', 'CA-1', 'El export real (9 MB) se reconoce y pasa a identificar el detector por su marca', async () => {
  const ok = !(await lote().isDisabled()); await lote().click(); await p.getByText('Identifica los detectores').waitFor({ timeout: 60000 }); const t = await txt(); await foto('EV-HU04-UI05_identificar');
  return [`listo=${ok}; ${(t.match(/Hanwei: identifica el detector.{0,60}/) ?? [''])[0]}`, ok && /Hanwei: identifica el detector/.test(t) && !/Crowcon: identifica/.test(t)];
});
await paso('UI-06', 'CA-1', 'Registrando la serie a mano se importa: el resultado dice cuántas lecturas entraron y muestra los avisos del archivo', async () => {
  await p.locator('main select').first().selectOption('nuevo'); const et = await p.getByText('Número de serie del detector Hanwei').count();
  await p.locator('main fieldset input[type=text]').first().fill('HW-UI-001'); const t0 = Date.now(); await lote().click();
  await p.waitForTimeout(8000); await foto('EV-HU04-UI06_importando'); const durante = (await txt()).match(/Importando[^.]{0,40}|Revisando[^.]{0,30}/)?.[0];
  await p.getByText(/lecturas nuevas de/).first().waitFor({ timeout: 400000 }); const s = Math.round((Date.now() - t0) / 1000); await p.waitForTimeout(2500); const t = await txt(); await foto('EV-HU04-UI06_resultado', true);
  const r = (t.match(/3 · RESULTADO DEL LOTE(.*?)4 · COBERTURA/i) ?? ['', ''])[1];
  return [`${s} s (mientras: «${durante}»); ${r}`, et === 1 && /50,187 lecturas nuevas de 50,200/.test(r) && /fuera de secuencia \(10\/07\/2026, 10\/07\/2027\)/.test(r)];
});
await paso('UI-07', 'CA-1', 'El archivo queda en la lista como Hanwei con su rango real (16/06 a 28/10/2025, sin 2026 ni 2027) y la cobertura no pide más', async () => { await abrir(); const t = await txt(); const l = (t.match(/s4\.xls.{0,120}/) ?? [''])[0]; return [l + ' · ' + (t.match(/Los exports importados[^.]*\./) ?? [''])[0], /Hanwei/.test(l) && /16 jun\. 2025.*28 oct\. 2025/.test(l) && /cubren todo/.test(t)]; });
await paso('UI-08', 'CA-1', 'El Panel muestra el detector Hanwei con sus 5 gases', async () => { await abrir('?equipo=HW-UI-001&gas=SO2'); await p.waitForTimeout(4000); const g = await p.locator('select').nth(1).locator('option').allInnerTexts(); await foto('EV-HU04-UI08_panel_so2', true); const t = await txt(); return [`${g.join(' / ')} · ${(t.match(/SO₂ fuera de límite[^.]{0,80}/) ?? [''])[0]}`, g.length === 5 && /SO₂/.test(g.join())]; });
await paso('UI-09', 'CA-1', 'Las alarmas que registró el equipo se ven en la jornada del 08/08/2025', async () => { await abrir('/jornadas?equipo=HW-UI-001&gas=SO2&desde=2025-08-08T00:00:00&hasta=2025-08-08T23:59:59'); await p.waitForTimeout(4000); const t = await txt(); await foto('EV-HU04-UI09_jornada', true); const m = [...new Set(t.match(/Alarma (High|STEL|Low|TWA|OL)/g) ?? [])]; return [`en pantalla: ${m.join(', ') || 'ninguna'}; ${(t.match(/\d+ alarmas? en \d+ de \d+ bloques/) ?? [''])[0]}`, /alarmas? en/.test(t)]; });
await paso('UI-10', 'CA-1', 'SO₂ usa la norma del espacio y NO, sin norma, dice «Sin umbral configurado»', async () => { await abrir('?equipo=HW-UI-001&gas=NO'); await p.waitForTimeout(3000); const t = await txt(); await foto('EV-HU04-UI10_sin_umbral'); return [(t.match(/Sin umbral configurado[^.]*\./) ?? ['no aparece'])[0], /Sin umbral configurado/.test(t)]; });
await paso('UI-11', 'Regresión', 'Crowcon sigue igual: identifica su detector y se importa', async () => { await abrir(); await marca('Crowcon'); await poner('crowcon.csv'); await lote().click(); await p.getByText('Crowcon: identifica el detector').waitFor({ timeout: 60000 }); await p.locator('main select').first().selectOption('nuevo'); const et = await p.getByText('Número de serie del detector Crowcon').count(); await p.locator('main fieldset input[type=text]').first().fill('CW-UI-001'); await lote().click(); await p.getByText(/lecturas nuevas de|Importar de todos modos|Revisa la cadencia/).first().waitFor({ timeout: 120000 }); const t = await txt(); return [(t.match(/crowcon\.csv — [^.]*\./) ?? t.match(/Revisa la cadencia.{0,80}/) ?? [''])[0], et === 1 && /60 lecturas nuevas/.test(t)]; });
await paso('UI-12', 'Regresión', 'Blackline sigue pidiendo 3 obligatorios y 2 opcionales', async () => { await abrir(); await marca('Blackline'); const t = await txt(); const a = (t.match(/OBLIGATORIO/g) ?? []).length, c = (t.match(/OPCIONAL/g) ?? []).length; return [`${a} obligatorios, ${c} opcionales; acepta ${await p.locator('input[type=file]').first().getAttribute('accept')}`, a === 3 && c === 2]; });
await paso('UI-13', 'CA-1', 'Los textos del módulo nombran a Hanwei (cabecera y «Formatos aceptados»)', async () => { const t = await txt(); await p.getByText('Formatos aceptados').first().click().catch(() => {}); await p.waitForTimeout(800); const t2 = await txt(); return [`cabecera: ${/Blackline, Crowcon y Hanwei/.test(t)}; formatos: ${(t2.match(/Hanwei \(\.xls\).{0,60}/) ?? ['no visible'])[0]}`, /Blackline, Crowcon y Hanwei/.test(t)]; });
reg('UI-14', 'General', 'Sin errores de JavaScript en el recorrido', `${errs.length} ${errs.slice(0, 2).join(';')}`, errs.length === 0);
writeFileSync(S + 'ui_resultados.json', JSON.stringify(res, null, 1)); await b.close(); await sql.end();
