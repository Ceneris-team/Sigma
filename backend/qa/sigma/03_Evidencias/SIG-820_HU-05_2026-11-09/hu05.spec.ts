import { expect, test, type Browser, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';

// SIG-820 · HU-05: conservar el archivo original importado, contra la pantalla y la API reales de SIGMA local.
const WEB = 'http://localhost:3002';
const API = 'http://localhost:3001/monitoreo/analisis-datos';
const PAGINA = `${WEB}/espacios/MINSUR/analisis-datos`;
const OUT = __dirname + '/out';
const NOMBRE = 'QA_SIG-820_medición_crowcon.csv';
const ARCHIVO = `${__dirname}/datos/${NOMBRE}`;
const BYTES = readFileSync(ARCHIVO);
const SHA = createHash('sha256').update(BYTES).digest('hex');
const SERIE = 'CW-QA-SIG820';
const env = readFileSync('C:/Proyectos/Sigma/backend/.env', 'utf8');
const sql = createRequire('C:/Proyectos/Sigma/backend/')('postgres')(env.match(/^DATABASE_URL=(.+)$/m)![1].trim(), { max: 1 });
const CLAVE = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8').match(/const password = '([^']+)'/)![1];
const ev: Record<string, unknown> = { archivo: { nombre: NOMBRE, bytes: BYTES.length, sha256: SHA, bomUtf8: BYTES.subarray(0, 3).toString('hex') === 'efbbbf', finDeLineaCRLF: BYTES.includes(Buffer.from('\r\n')) } };
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');

let ip = 120;
async function entrar(browser: Browser, email: string) {
  ip += 1;
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true, extraHTTPHeaders: { 'X-Forwarded-For': `203.0.113.${ip}` } });
  const page = await ctx.newPage();
  await page.goto(`${WEB}/login`);
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(CLAVE);
  await page.getByRole('button', { name: /Ingresar al sistema/ }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 });
  return page;
}
const fila = (p: Page, nombre: string) => p.locator('li').filter({ hasText: nombre }).filter({ has: p.getByRole('button', { name: /Quitar/ }) });
async function foto(p: Page, n: string, loc?: ReturnType<Page['locator']>) {
  if (loc) await loc.scrollIntoViewIfNeeded();
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${OUT}/${n}.png` });
}
async function abrirModulo(p: Page) {
  await p.goto(PAGINA);
  await expect(p.getByRole('button', { name: /Subir archivos/ })).toBeVisible({ timeout: 60_000 });
}
async function desplegarArchivos(p: Page) {
  const lista = p.getByRole('button', { name: /\d+ archivos?/ }).first();
  if ((await lista.getAttribute('aria-expanded')) !== 'true') await lista.click();
}

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  // Deja el escenario limpio si quedó de una corrida anterior (solo datos de esta prueba).
  const viejas = await sql`select id from gas_importaciones where nombre_archivo = ${NOMBRE}`;
  for (const v of viejas) { await sql`delete from gas_lectura_fuentes where importacion_id = ${v.id}`; await sql`delete from gas_lecturas where importacion_id = ${v.id}`; await sql`delete from gas_importaciones where id = ${v.id}`; }
  // La auditoría y los originales de corridas anteriores se quedan: la tabla de auditoría no admite UPDATE ni DELETE.
  try { await sql`delete from auditoria_acciones where accion = 'gas_importacion.eliminar' and datos_antes->>'nombreArchivo' = ${NOMBRE}`; ev.auditoriaInmutable = 'DELETE aceptado'; }
  catch (e) { ev.auditoriaInmutable = (e as Error).message; }
});
test.afterAll(async () => { writeFileSync(`${OUT}/EV-HU05_resultados.json`, JSON.stringify(ev, null, 2)); await sql.end(); });

let importacionId = '';

test('CA1 y CA2: importar desde la pantalla guarda el original asociado y "Descargar original" lo devuelve tal cual', async ({ browser }) => {
  const page = await entrar(browser, 'minsur.higienista@local.test');
  await abrirModulo(page);
  await page.getByRole('button', { name: /Subir archivos/ }).click();
  await page.getByRole('radio', { name: /Crowcon/ }).click();
  await page.locator('input[type="file"]').setInputFiles(ARCHIVO);
  await expect(page.getByText(/Listo para enviar 1 archivo/)).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  const selector = page.getByRole('combobox', { name: new RegExp(`Detector de ${NOMBRE}`) });
  await expect(selector).toBeVisible({ timeout: 30_000 });
  const yaRegistrado = (await selector.locator('option').allInnerTexts()).find((t) => t.includes(SERIE));
  if (yaRegistrado) await selector.selectOption({ label: yaRegistrado });
  else { await selector.selectOption('nuevo'); await page.getByLabel(/Número de serie del detector Crowcon/).fill(SERIE); }
  await foto(page, 'EV-HU05-01_identificar-detector');
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  const deTodos = page.getByRole('button', { name: 'Importar de todos modos' });
  const aviso = page.getByText(/lecturas nuevas de \d+ filas/).filter({ hasText: NOMBRE }).first();
  await Promise.race([
    deTodos.waitFor({ timeout: 30_000 }).then(() => deTodos.click()).catch(() => undefined),
    aviso.waitFor({ timeout: 60_000 }),
  ]);
  await expect(aviso).toBeVisible({ timeout: 60_000 });
  ev.avisoImportacion = await aviso.innerText();
  await desplegarArchivos(page);
  await expect(fila(page, NOMBRE)).toBeVisible({ timeout: 60_000 });

  // CA1: en la base, el original queda asociado a la importación con los mismos bytes.
  const [imp] = await sql`select i.id, i.filas_importadas, i.programa_id, o.id as original_id, o.importacion_id, o.sha256, o.tamano_bytes, o.tipo_mime, o.contenido, o.creado_por,
      (select email from usuarios where id = o.creado_por) as creado_por_email, p.codigo
    from gas_importaciones i join programas p on p.id = i.programa_id left join gas_archivos_originales o on o.importacion_id = i.id where i.nombre_archivo = ${NOMBRE}`;
  importacionId = imp.id;
  ev.ca1 = { importacionId: imp.id, espacio: imp.codigo, lecturasImportadas: imp.filas_importadas, originalAsociado: imp.importacion_id === imp.id,
    sha256Guardado: imp.sha256, tamanoGuardado: imp.tamano_bytes, tipoMime: imp.tipo_mime, creadoPor: imp.creado_por_email,
    bytesIdenticos: Buffer.compare(Buffer.from(imp.contenido), BYTES) === 0 };
  expect(imp.importacion_id).toBe(imp.id);
  expect(imp.sha256).toBe(SHA);
  expect(Buffer.compare(Buffer.from(imp.contenido), BYTES)).toBe(0);
  expect(imp.creado_por_email).toBe('minsur.higienista@local.test');
  const boton = fila(page, NOMBRE).getByRole('button', { name: `Descargar original de ${NOMBRE}` });
  ev.ca1.tooltip = await boton.getAttribute('title');
  await foto(page, 'EV-HU05-02_importado-con-original', fila(page, NOMBRE));

  // CA2: el botón entrega el archivo tal cual se subió.
  const [resp, descarga] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith(`/importaciones/${imp.id}/original`)),
    page.waitForEvent('download'),
    boton.click(),
  ]);
  const bajado = readFileSync((await descarga.path())!);
  const h = resp.headers();
  ev.ca2 = { nombreSugerido: descarga.suggestedFilename(), bytes: bajado.length, sha256: sha(bajado), identico: Buffer.compare(bajado, BYTES) === 0,
    cabeceras: { 'content-type': h['content-type'], 'content-disposition': h['content-disposition'], 'cache-control': h['cache-control'], 'x-archivo-sha256': h['x-archivo-sha256'], 'x-content-type-options': h['x-content-type-options'] } };
  expect(Buffer.compare(bajado, BYTES)).toBe(0);
  expect(descarga.suggestedFilename()).toBe(NOMBRE);
  expect(h['x-archivo-sha256']).toBe(SHA);

  // Importación previa a HU-05: no ofrece un original que no existe.
  const antigua = fila(page, 'QA_SIG-185_sintetico.xlsx').getByRole('button', { name: /Descargar original/ });
  ev.importacionAnterior = { deshabilitado: await antigua.isDisabled(), tooltip: await antigua.getAttribute('title') };
  await page.context().close();
});

test('CA3: quitar la importación registra quién y cuándo, y el original sigue disponible en el historial', async ({ browser }) => {
  const page = await entrar(browser, 'minsur.higienista@local.test');
  await abrirModulo(page);
  await desplegarArchivos(page);
  await fila(page, NOMBRE).getByRole('button', { name: /Quitar/ }).click();
  const dialogo = page.getByRole('alertdialog');
  await expect(dialogo).toContainText('¿Quitar esta importación?');
  ev.ca3Modal = (await dialogo.innerText()).replace(/\s+/g, ' ');
  await foto(page, 'EV-HU05-03_confirmar-quitar');
  const antes = new Date();
  await dialogo.getByRole('button', { name: /Sí, quitar importación/ }).click();
  await expect(fila(page, NOMBRE)).toHaveCount(0, { timeout: 30_000 });
  const despues = new Date();

  const [aud] = await sql`select a.usuario_id, (select email from usuarios where id = a.usuario_id) as email, a.ip_origen, a.created_at, a.registro_id, a.datos_antes
    from auditoria_acciones a where a.accion = 'gas_importacion.eliminar' and a.registro_id = ${importacionId}`;
  const [orig] = await sql`select importacion_id, sha256, contenido from gas_archivos_originales where id = ${importacionId}`;
  const [imp] = await sql`select count(*)::int n from gas_importaciones where id = ${importacionId}`;
  ev.ca3 = { auditoria: { quien: aud.email, nombre: aud.datos_antes.usuarioNombre, cuando: new Date(aud.created_at).toISOString(), ip: aud.ip_origen, archivo: aud.datos_antes.nombreArchivo, sha256: aud.datos_antes.sha256 },
    dentroDeLaVentanaDelClic: new Date(aud.created_at) >= new Date(antes.getTime() - 2000) && new Date(aud.created_at) <= new Date(despues.getTime() + 2000),
    importacionBorrada: imp.n === 0, originalConservado: !!orig, originalDesasociado: orig?.importacion_id === null, originalIntacto: orig ? sha(Buffer.from(orig.contenido)) === SHA : false };
  expect(aud.email).toBe('minsur.higienista@local.test');
  expect(imp.n).toBe(0);
  expect(orig.sha256).toBe(SHA);

  await page.getByRole('button', { name: /Historial de eliminaciones/ }).click();
  const filaHist = page.getByRole('row').filter({ hasText: NOMBRE }).first();
  await expect(filaHist).toBeVisible({ timeout: 30_000 });
  ev.ca3Historial = (await filaHist.innerText()).replace(/\s+/g, ' ');
  expect(ev.ca3Historial).toContain('Elena');
  await foto(page, 'EV-HU05-04_historial-eliminaciones', filaHist);
  const [descarga] = await Promise.all([page.waitForEvent('download'), filaHist.getByRole('button', { name: /Descargar original/ }).click()]);
  const bajado = readFileSync((await descarga.path())!);
  ev.ca3DescargaDesdeHistorial = { nombre: descarga.suggestedFilename(), identico: Buffer.compare(bajado, BYTES) === 0 };
  expect(Buffer.compare(bajado, BYTES)).toBe(0);
  await page.context().close();
});

test('Permisos e integridad: otro espacio, sin sesión y archivo alterado', async ({ browser }) => {
  const url = `${API}/importaciones/${importacionId}/original`;
  const pablo = await entrar(browser, 'sm.admin@local.test');
  const sofia = await entrar(browser, 'minsur.soporte@local.test');
  const mario = await entrar(browser, 'minsur.admin@local.test');
  const anonimo = await browser.newContext();
  const estado = async (p: Page | null, u: string, method = 'GET') => {
    const r = p ? await p.request.fetch(u, { method }) : await anonimo.request.fetch(u, { method });
    return r.status();
  };
  ev.permisos = {
    sinSesion: { descargar: await estado(null, url), historial: await estado(null, `${API}/importaciones/historial`) },
    otroEspacio_SM_Pablo: { descargar: await estado(pablo, url), historialIncluyeElArchivo: JSON.stringify(await (await pablo.request.get(`${API}/importaciones/historial`)).json()).includes(NOMBRE) },
    soporte_MINSUR_Sofia: { descargar: await estado(sofia, url), historial: await estado(sofia, `${API}/importaciones/historial`) },
    admin_MINSUR_Mario: { descargar: await estado(mario, url) },
    idNoUuid: await estado(mario, `${API}/importaciones/abc/original`),
    idInexistente: await estado(mario, `${API}/importaciones/00000000-0000-4000-8000-000000000000/original`),
  };
  expect(ev.permisos).toMatchObject({ sinSesion: { descargar: 401 }, otroEspacio_SM_Pablo: { historialIncluyeElArchivo: false }, admin_MINSUR_Mario: { descargar: 200 } });
  expect([403, 404]).toContain((ev.permisos as any).otroEspacio_SM_Pablo.descargar);

  // Integridad (SIG-790): se altera un byte en la base sin cambiar el tamaño y luego se restaura.
  const alterado = Buffer.from(BYTES); alterado[alterado.length - 3] ^= 0x01;
  await sql`update gas_archivos_originales set contenido = ${alterado} where id = ${importacionId}`;
  const r = await mario.request.get(url);
  ev.integridad = { conUnByteAlterado: r.status(), mensaje: (await r.json()).message };
  await sql`update gas_archivos_originales set contenido = ${BYTES} where id = ${importacionId}`;
  ev.integridad.restaurado = await estado(mario, url);
  expect(ev.integridad).toMatchObject({ conUnByteAlterado: 409, restaurado: 200 });
  for (const p of [pablo, sofia, mario]) await p.context().close();
  await anonimo.close();
});
