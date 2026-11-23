// SIG-669 · QA HU-39 · pantalla en Edge (plantillas por marca/modelo y revisión antes de guardar).
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const require = createRequire('C:/Proyectos/CERVEMANT/apps/client/package.json');
const { chromium } = require('@playwright/test');
const PSQL = 'C:/Program Files/PostgreSQL/18/bin/psql.exe';
const psql = (q) => execFileSync(PSQL, ['-h', 'localhost', '-p', '5435', '-U', 'qa', '-d', 'sigma_hu39', '-Atc', q], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const pass = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8').match(/const password = '([^']+)'/)[1];
const { dos } = JSON.parse(readFileSync('datos_prueba.json', 'utf8'));
mkdirSync('capturas', { recursive: true });
const res = [];
const reg = (id, ca, prueba, esperado, obtenido, ok) => { res.push({ id, ca, prueba, esperado, obtenido: String(obtenido).replace(/\s+/g, ' ').slice(0, 260), ok: !!ok }); console.log(ok ? 'OK  ' : 'FAIL', id, `[${ca}]`, prueba, '→', String(obtenido).replace(/\s+/g, ' ').slice(0, 150)); };
const BASE = 'http://localhost:3002/espacios/MINSUR';
async function cdpShot(pg, ruta, clip) { const c = await pg.context().newCDPSession(pg); const { data } = await c.send('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: 1 }, captureBeyondViewport: true }); writeFileSync(ruta, Buffer.from(data, 'base64')); await c.detach(); }
async function foto(pg, nombre, loc, alto = 900, antes = 40) {
  await loc.scrollIntoViewIfNeeded(); await pg.waitForTimeout(300);
  const y = await loc.evaluate((h) => h.getBoundingClientRect().top + window.scrollY);
  await cdpShot(pg, `capturas/${nombre}.png`, { x: 0, y: Math.max(0, y - antes), width: 1440, height: alto });
}
const b = await chromium.launch({ channel: 'msedge' });
const errores = [];
async function sesion(correo) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'es-PE', timezoneId: 'America/Lima' });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errores.push(e.message));
  await p.goto('http://localhost:3002/login'); await p.fill('input[type="email"]', correo); await p.fill('input[type="password"]', pass); await p.keyboard.press('Enter');
  await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 45000 }).catch(() => {});
  return p;
}

// ── CA2 en pantalla: el administrador configura una plantilla ────────────────
const a = await sesion('minsur.admin@local.test');
await a.goto(`${BASE}/campo`, { waitUntil: 'load' });
const enlace = a.getByRole('link', { name: 'Plantillas de extracción PDF' }).first();
await enlace.waitFor({ timeout: 60000 });
reg('UI-01', 'CA2', 'El administrador ve el acceso «Plantillas de extracción PDF» en Campo', 'visible', 'visible', true);
await enlace.click();
await a.getByRole('heading', { name: 'Plantillas de extracción PDF', level: 1 }).last().waitFor({ timeout: 60000 });
await a.getByRole('heading', { name: 'Equipos configurados' }).waitFor({ timeout: 20000 });
await a.getByText(/Larson Davis/).first().waitFor({ timeout: 20000 }); const listado = await a.locator('main').innerText();
reg('UI-02', 'CA2', 'La pantalla lista los equipos configurados por marca y modelo', 'Larson Davis Spartan 730 y Quest SoundPro', listado.slice(0, 200), /Larson Davis/.test(listado) && /Quest/.test(listado));
const modelo = `SV 104A ${Date.now().toString(36).slice(-3)}`;
await a.getByLabel('Agente', { exact: false }).first().selectOption({ label: dos.nombre }).catch(async () => {
  const sel = a.locator('select').first(); const v = await sel.locator('option', { hasText: dos.nombre }).getAttribute('value'); await sel.selectOption(v);
});
await a.getByLabel('Marca').fill('Svantek');
await a.getByLabel('Modelo').fill(modelo);
const ident = a.locator('textarea').first();
await ident.fill(`Svantek\n${modelo}`);
await a.getByLabel('Campo de la ficha').first().locator('option', { hasText: /Resultado/ }).first().waitFor({ state: 'attached', timeout: 15000 });
const opcResultado = await a.getByLabel('Campo de la ficha').first().locator('option', { hasText: /Resultado/ }).first().getAttribute('value');
await a.getByLabel('Campo de la ficha').first().selectOption(opcResultado);
await a.getByLabel('Rótulo del PDF').first().fill('LAeq');
await foto(a, 'EV-HU39-03_nueva_plantilla', a.getByRole('heading', { name: 'Nueva plantilla' }), 900, 60);
await a.getByRole('button', { name: 'Guardar plantilla' }).click();
await a.getByRole('status').first().waitFor({ timeout: 15000 });
const msgGuardar = await a.getByRole('status').first().innerText();
const enBd = psql(`select count(*) from plantillas_extraccion_pdf where modelo='${modelo}'`);
reg('UI-03', 'CA2', 'Crear una plantilla desde la pantalla (Svantek)', 'mensaje de éxito y 1 fila en la base', `${msgGuardar} · filas=${enBd}`, enBd === '1');
await a.reload({ waitUntil: 'load' });
await a.getByRole('heading', { name: 'Equipos configurados' }).waitFor({ timeout: 30000 });
await a.getByText(new RegExp(`Svantek.*${modelo.split(' ').pop()}`)).first().waitFor({ timeout: 15000 });
reg('UI-04', 'CA2', 'La plantilla nueva aparece en el listado tras recargar', 'visible', `Svantek ${modelo}`, true);
await foto(a, 'EV-HU39-02_listado_plantillas', a.getByRole('heading', { name: 'Plantillas de extracción PDF', level: 1 }).last(), 800, 30);

// ── El supervisor no configura plantillas ────────────────────────────────────
const s = await sesion('minsur.higienista@local.test');
await s.goto(`${BASE}/campo`, { waitUntil: 'load' });
await s.waitForTimeout(4000);
reg('UI-05', 'CA2', 'El supervisor no ve el acceso a las plantillas', 'oculto', `enlaces=${await s.getByRole('link', { name: 'Plantillas de extracción PDF' }).count()}`, (await s.getByRole('link', { name: 'Plantillas de extracción PDF' }).count()) === 0);
await s.goto(`${BASE}/campo/plantillas-pdf`, { waitUntil: 'load' });
await s.waitForTimeout(5000);
const txtSup = await s.locator('main').innerText().catch(() => '');
reg('UI-06', 'CA2', 'Entrando por URL, el supervisor no puede configurar', 'sin formulario de plantillas', txtSup.slice(0, 160), (await s.getByRole('button', { name: 'Guardar plantilla' }).count()) === 0);

// ── CA1 + CA3 en la ficha única: detectar, revisar, confirmar y guardar ──────
const fichasAntes = psql(`select count(*) from fichas_monitoreo where agente_id='${dos.id}'`);
const proyecto = psql("select p.id from proyectos p join programas g on g.id=p.programa_id where g.codigo='MINSUR' and p.nombre='QA-SIG645 Proyecto Norte'");
await s.goto(`${BASE}/campo/ficha?agente_id=${dos.id}&proyecto_id=${proyecto}`, { waitUntil: 'load' });
await s.getByRole('heading', { name: 'Autocompletar desde el PDF del equipo' }).waitFor({ timeout: 60000 });
reg('UI-07', 'CA3', 'La ficha única del agente ofrece «Autocompletar desde el PDF del equipo»', 'visible', 'visible', true);
const inputPdf = s.locator('input[type="file"][accept*="pdf"]');
await inputPdf.setInputFiles('pdfs/C_casella.pdf');
await s.getByRole('alert').filter({ hasText: /No se identificó el equipo/ }).waitFor({ timeout: 20000 });
reg('UI-08', 'CA1', 'Un PDF de un equipo sin plantilla muestra el motivo', '«No se identificó el equipo…»', await s.getByRole('alert').filter({ hasText: /No se identificó/ }).first().innerText(), true);
await inputPdf.setInputFiles('pdfs/D_escaneado_sin_texto.pdf');
await s.getByRole('alert').filter({ hasText: /texto extraíble/ }).waitFor({ timeout: 20000 });
reg('UI-09', 'CA1', 'Un PDF escaneado muestra el motivo', '«no contiene texto extraíble»', 'visible', true);
await inputPdf.setInputFiles('pdfs/A_larson_davis_spartan730.pdf');
await s.getByRole('heading', { name: 'Larson Davis Spartan 730' }).waitFor({ timeout: 20000 });
reg('UI-10', 'CA1', 'Al subir el PDF se identifica el equipo solo', 'título «Larson Davis Spartan 730»', 'visible', true);
const rev = (campo) => s.locator(`[id^="revision-pdf-"][id$="-${campo}"]`).first();
const valoresRev = { resultado: await rev('c_resultado').inputValue(), serie: await rev('c_serie').inputValue(), fecha: await rev('c_fecha_med').inputValue() };
reg('UI-11', 'CA3', 'La revisión muestra los valores extraídos para corregirlos', 'resultado 85.3, serie SP730-0451, fecha 2026-11-20', JSON.stringify(valoresRev), valoresRev.resultado === '85.3' && valoresRev.serie === 'SP730-0451' && valoresRev.fecha === '2026-11-20');
const principalAntes = await s.locator('#fd-s_resultados-c_resultado').inputValue();
reg('UI-12', 'CA3', 'Antes de confirmar, la ficha NO cambia', 'resultado de la ficha vacío', `«${principalAntes}»`, principalAntes === '');
await foto(s, 'EV-HU39-04_revision_antes_de_confirmar', s.getByRole('heading', { name: 'Autocompletar desde el PDF del equipo' }), 950, 30);
await rev('c_resultado').fill('85.4');
await s.getByRole('button', { name: 'Confirmar y aplicar valores' }).click();
await s.getByText('Valores aplicados a la ficha. Guarda la ficha para registrarlos.').waitFor({ timeout: 10000 });
const aplicado = { resultado: await s.locator('#fd-s_resultados-c_resultado').inputValue(), serie: await s.locator('#fd-s_equipo_pdf-c_serie').inputValue(), condicion: await s.locator('#fd-s_resultados-c_condicion').inputValue() };
reg('UI-13', 'CA3', 'Al confirmar se aplican a la ficha, con la corrección del usuario', 'resultado 85.4 (corregido), serie y condición', JSON.stringify(aplicado), aplicado.resultado === '85.4' && aplicado.serie === 'SP730-0451' && aplicado.condicion === 'Normal');
const fichasTrasConfirmar = psql(`select count(*) from fichas_monitoreo where agente_id='${dos.id}'`); reg('UI-14', 'CA3', 'Confirmar no guarda: no se crea ninguna ficha en la base', `mismas fichas que antes (${fichasAntes})`, fichasTrasConfirmar, fichasTrasConfirmar === fichasAntes);
// Descartar
await inputPdf.setInputFiles('pdfs/A_larson_davis_spartan730.pdf');
await s.getByRole('heading', { name: 'Larson Davis Spartan 730' }).waitFor({ timeout: 20000 });
await rev('c_resultado').fill('99');
await s.getByRole('button', { name: 'Descartar extracción' }).click();
await s.waitForTimeout(500);
reg('UI-15', 'CA3', '«Descartar extracción» no toca la ficha', 'resultado sigue en 85.4', await s.locator('#fd-s_resultados-c_resultado').inputValue(), (await s.locator('#fd-s_resultados-c_resultado').inputValue()) === '85.4');
// Guardar la ficha
await s.locator('#fd-fecha').fill('2026-11-20');
await s.locator('#fd-hi').fill('08:00');
await s.locator('#fd-hf').fill('16:00');
if (await s.locator('#fd-nombre').count()) await s.locator('#fd-nombre').fill('QA HU39 Trabajador sintético');
await s.getByRole('button', { name: 'Guardar borrador' }).click();
await s.waitForTimeout(5000);
const guardado = psql(`select coalesce((select (datos_agente->>'resultado') || '|' || (datos_agente->>'serie') || '|' || (datos_agente->>'condicion') from fichas_monitoreo where agente_id='${dos.id}' order by created_at desc limit 1), 'ninguna') || ' / fichas ' || (select count(*) from fichas_monitoreo where agente_id='${dos.id}')`);
const avisoGuardar = await s.getByRole('alert').allInnerTexts().catch(() => []);
reg('UI-16', 'CA3', 'Al guardar la ficha se registran los valores confirmados', '85.4|SP730-0451|Normal en una ficha nueva', `${guardado} ${avisoGuardar.join(' | ').slice(0, 120)}`, guardado === `85.4|SP730-0451|Normal / fichas ${Number(fichasAntes) + 1}`);
await foto(s, 'EV-HU39-05_ficha_con_valores_aplicados', s.locator('#fd-s_resultados-c_resultado'), 700, 300);
reg('UI-17', 'Calidad', 'Sin errores de JavaScript', 'ninguno', errores.join(' | ') || 'ninguno', errores.length === 0);

await b.close();
const ok = res.filter((x) => x.ok).length;
console.log(`\n${ok}/${res.length} OK`);
writeFileSync('EV-HU39-06_pantalla.json', JSON.stringify({ fecha: new Date().toISOString(), navegador: 'Microsoft Edge (Playwright)', ok, total: res.length, res }, null, 2));
writeFileSync('EV-HU39-06_pantalla.txt', res.map((x) => `${x.ok ? 'OK  ' : 'FALLA'} ${x.id} [${x.ca}] ${x.prueba}\n      esperado: ${x.esperado}\n      obtenido: ${x.obtenido}`).join('\n') + `\n\n${ok}/${res.length} OK\n`);
