import { expect, test, type Browser, type Page } from '@playwright/test';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';

// SIG-645 · HU-35: exportación Excel por agente, contra la pantalla y la API reales de SIGMA local (MINSUR, datos de datos.sql).
const WEB = 'http://localhost:3002';
const API = 'http://localhost:3001/monitoreo/base-datos';
const PAGINA = `${WEB}/espacios/MINSUR/base-datos`;
const OUT = __dirname + '/out';
const req = createRequire('C:/Proyectos/Sigma/backend/');
const ExcelJS = req('exceljs');
const env = readFileSync('C:/Proyectos/Sigma/backend/.env', 'utf8');
const sql = req('postgres')(env.match(/^DATABASE_URL=(.+)$/m)![1].trim(), { max: 1, onnotice: () => {} });
const CLAVE = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8').match(/const password = '([^']+)'/)![1];
const ev: Record<string, any> = {};

let ip = 160;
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
async function leerExcel(buf: Buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets[0];
  const filas: string[][] = [];
  ws.eachRow((r: any) => filas.push((r.values as any[]).slice(1).map((v) => (v == null ? '' : typeof v === 'object' && v.richText ? v.richText.map((t: any) => t.text).join('') : String(v)).replace(/\s+/g, ' ').trim())));
  const iEnc = filas.findIndex((f) => f.some((c) => /NOMBRE DEL TRABAJADOR|TRABAJADOR/i.test(c)));
  return { hoja: ws.name, encabezados: filas[iEnc] ?? [], datos: filas.slice(iEnc + 1).filter((f) => f.some((c) => c)) };
}
const seleccionadas = (p: Page) => p.getByRole('dialog').locator('ol > li').filter({ has: p.getByRole('button', { name: 'Quitar' }) });
async function textosSeleccion(p: Page) {
  return (await seleccionadas(p).locator('span:nth-child(2)').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
}
async function foto(p: Page, n: string) { await p.waitForTimeout(500); await p.screenshot({ path: `${OUT}/${n}.png` }); }
async function pedirYEsperar(p: Page, agenteNombre: string) {
  const t0 = Date.now();
  const [resp] = await Promise.all([
    p.waitForResponse((r) => r.url().endsWith('/monitoreo/base-datos/exportaciones') && r.request().method() === 'POST'),
    p.getByRole('button', { name: 'Generar Excel' }).click(),
  ]);
  const cuerpo = await resp.json();
  const aviso = p.getByRole('status').filter({ hasText: new RegExp(`Tu Excel de ${agenteNombre} está listo \\((\\d+) filas\\)`) }).first();
  await expect(aviso).toBeVisible({ timeout: 60_000 });
  return { status: resp.status(), msRespuesta: resp.request().timing().responseEnd, estadoInicial: cuerpo.estado, id: cuerpo.id, aviso: (await aviso.innerText()).replace(/\s+/g, ' ').trim(), msHastaAviso: Date.now() - t0 };
}
async function descargar(p: Page, id: string) {
  const r = await p.request.get(`${API}/exportaciones/${id}/descargar`);
  expect(r.status()).toBe(200);
  return { cabecera: r.headers()['content-disposition'], ...(await leerExcel(Buffer.from(await r.body()))) };
}

test.describe.configure({ mode: 'serial' });
let mario: Page;
let dosimetria = '';
let vibracion = '';
let exportDosimetria = '';
test.beforeAll(async ({ browser }) => {
  const ag = await sql`select id, nombre from agentes_monitoreo where programa_id = 'be693524-66db-4d6a-b003-4207339cd023' and nombre in ('Dosimetría', 'Vibración Cuerpo Completo')`;
  dosimetria = ag.find((a: any) => a.nombre === 'Dosimetría').id;
  vibracion = ag.find((a: any) => a.nombre === 'Vibración Cuerpo Completo').id;
  await sql`delete from exportacion_columnas_agente where agente_id in (${dosimetria}, ${vibracion})`;
  mario = await entrar(browser, 'minsur.admin@local.test');
});
test.afterAll(async () => { writeFileSync(`${OUT}/EV-HU35_resultados.json`, JSON.stringify(ev, null, 2)); await sql.end(); });

test('CA1: seleccionar y ordenar las columnas por agente; el Excel respeta la configuración', async () => {
  await mario.goto(PAGINA);
  await expect(mario.getByRole('button', { name: 'Generar Excel' })).toBeVisible({ timeout: 60_000 });
  await mario.locator('#exp-agente').selectOption({ label: 'Dosimetría' });
  await mario.getByRole('button', { name: /Configurar columnas de Dosimetría/ }).click();
  await expect(mario.getByRole('dialog')).toContainText('Columnas del Excel · Dosimetría');
  await expect(seleccionadas(mario).first()).toBeVisible({ timeout: 30_000 });
  const sugeridas = await textosSeleccion(mario);
  // Quitar las tres primeras columnas y subir «NOMBRE DEL TRABAJADOR» al primer lugar.
  const quitadas = sugeridas.slice(0, 3);
  for (let i = 0; i < 3; i++) await seleccionadas(mario).first().getByRole('button', { name: 'Quitar' }).click();
  const objetivo = (await textosSeleccion(mario)).findIndex((t) => /NOMBRE DEL TRABAJADOR/i.test(t));
  expect(objetivo).toBeGreaterThan(0);
  for (let i = objetivo; i > 0; i--) await seleccionadas(mario).nth(i).getByRole('button', { name: 'Subir' }).click();
  const elegidas = await textosSeleccion(mario);
  await foto(mario, 'EV-HU35-01_configurar-columnas');
  await mario.getByRole('button', { name: 'Guardar columnas' }).click();
  await expect(mario.getByText(/Columnas de Dosimetría guardadas: \d+/)).toBeVisible({ timeout: 30_000 });
  ev.ca1 = { sugeridas: sugeridas.length, quitadas, primeraTrasMover: elegidas[0], guardadas: elegidas.length,
    mensaje: await mario.getByText(/Columnas de Dosimetría guardadas: \d+/).first().innerText() };
  const api = await (await mario.request.get(`${API}/columnas/${dosimetria}`)).json();
  ev.ca1.api = { configurada: api.configurada, columnas: api.columnas?.length };
  expect(api.columnas.length).toBe(elegidas.length);

  // El Excel de Dosimetría sale con esas columnas, en ese orden.
  const pedido = await pedirYEsperar(mario, 'Dosimetría');
  exportDosimetria = pedido.id;
  const x = await descargar(mario, pedido.id);
  ev.ca1.excel = { columnas: x.encabezados.length, primeras: x.encabezados.slice(0, 5), contieneQuitadas: quitadas.filter((q) => x.encabezados.includes(q)), ordenIgual: JSON.stringify(x.encabezados) === JSON.stringify(elegidas) };
  expect(x.encabezados.length).toBe(elegidas.length);
  expect(x.encabezados).toEqual(elegidas);

  // Otro agente no hereda la configuración: Vibración sin configurar sale con el formato auditado completo (70).
  await mario.locator('#exp-agente').selectOption({ label: 'Vibración Cuerpo Completo' });
  const pv = await pedirYEsperar(mario, 'Vibración Cuerpo Completo');
  const xv = await descargar(mario, pv.id);
  ev.ca1.otroAgente = { agente: 'Vibración Cuerpo Completo', columnasHoja: xv.encabezados.length, encabezados: xv.encabezados.filter((h) => h).length, columnaAVacia: xv.encabezados[0] === '', filas: xv.datos.length };
  expect(xv.encabezados.filter((h) => h).length).toBe(70);

  // Validaciones de la configuración.
  const put = async (columnas: unknown) => (await mario.request.put(`${API}/columnas/${dosimetria}`, { data: { columnas } })).status();
  ev.ca1.validaciones = { vacia: await put([]), repetida: await put(['nombreTrabajador', 'nombreTrabajador']), desconocida: await put(['columnaInventada']) };
  expect(ev.ca1.validaciones).toEqual({ vacia: 400, repetida: 400, desconocida: 400 });
});

test('CA2: la exportación responde al instante (202), se genera en segundo plano y avisa al terminar', async () => {
  await mario.goto(PAGINA);
  await expect(mario.getByRole('button', { name: 'Generar Excel' })).toBeVisible({ timeout: 60_000 });
  await mario.locator('#exp-agente').selectOption({ label: 'Dosimetría' });
  const p = await pedirYEsperar(mario, 'Dosimetría');
  ev.ca2 = p;
  expect(p.status).toBe(202);
  expect(['pendiente', 'procesando']).toContain(p.estadoInicial);
  const fila = mario.getByRole('row').filter({ hasText: 'Dosimetría' }).first();
  ev.ca2.filaMisExportaciones = (await fila.innerText()).replace(/\s+/g, ' ').trim();
  await foto(mario, 'EV-HU35-02_aviso-excel-listo');
  const [db] = await sql`select estado, filas, created_at, terminado_en, expira_en, aviso_visto_en, archivo from exportaciones_excel where id = ${p.id}`;
  ev.ca2.base = { estado: db.estado, filas: db.filas, segundosGeneracion: (new Date(db.terminado_en).getTime() - new Date(db.created_at).getTime()) / 1000,
    diasVigencia: Math.round((new Date(db.expira_en).getTime() - new Date(db.terminado_en).getTime()) / 86_400_000), archivo: db.archivo };
  const [noti] = await sql`select count(*)::int n from notificaciones_espacio where created_at >= ${db.created_at}`;
  ev.ca2.notificacionesEspacio = noti.n;
  // El aviso se muestra una sola vez: al recargar ya no aparece.
  await mario.getByRole('button', { name: 'Cerrar aviso' }).first().click().catch(() => undefined);
  await mario.reload();
  await expect(mario.getByRole('button', { name: 'Generar Excel' })).toBeVisible({ timeout: 60_000 });
  await mario.waitForTimeout(5000);
  ev.ca2.avisoTrasRecargar = await mario.getByText(new RegExp(`Tu Excel de Dosimetría está listo`)).count();
  // El archivo no se sirve como estático.
  ev.ca2.rutaEstatica = { uploads: (await mario.request.get(`http://localhost:3001/uploads/${db.archivo}`)).status(), storage: (await mario.request.get(`http://localhost:3001/storage/exportaciones/${db.archivo}`)).status() };
});

test('CA3: filtrar por fecha, estado, sede y monitorista', async () => {
  await mario.goto(PAGINA);
  await expect(mario.getByRole('button', { name: 'Generar Excel' })).toBeVisible({ timeout: 60_000 });
  await mario.locator('#exp-agente').selectOption({ label: 'Dosimetría' });
  await mario.locator('#exp-desde').fill('2026-10-10');
  await mario.locator('#exp-hasta').fill('2026-11-05');
  const estadoBoton = async (n: string) => mario.getByRole('button', { name: n, exact: true }).getAttribute('aria-pressed');
  ev.ca3EstadosPorDefecto = { Aprobada: await estadoBoton('Aprobada'), Observada: await estadoBoton('Observada') };
  for (const n of ['Aprobada', 'Observada']) if ((await estadoBoton(n)) !== 'true') await mario.getByRole('button', { name: n, exact: true }).click();
  ev.ca3EstadosElegidos = { Aprobada: await estadoBoton('Aprobada'), Observada: await estadoBoton('Observada') };
  await mario.locator('#exp-sede').selectOption({ label: 'QA-SIG645 Sede Norte' });
  await mario.locator('#exp-monitorista').selectOption({ label: 'Luis Pérez' });
  await foto(mario, 'EV-HU35-03_filtros');
  const p = await pedirYEsperar(mario, 'Dosimetría');
  const x = await descargar(mario, p.id);
  const iNombre = x.encabezados.findIndex((h) => /NOMBRE DEL TRABAJADOR/i.test(h));
  const nombres = x.datos.map((f) => f[iNombre]).sort();
  ev.ca3 = { filtros: 'Dosimetría · 10/10–05/11 · Aprobada + Observada · QA-SIG645 Sede Norte · Luis Pérez', aviso: p.aviso, trabajadores: nombres,
    esperado: ['QA Carlos Ramos', 'QA Miguel Sánchez'] };
  expect(nombres).toEqual(['QA Carlos Ramos', 'QA Miguel Sánchez']);
  await foto(mario, 'EV-HU35-04_resultado-filtrado');

  // Combinaciones por API (mismo endpoint que la pantalla), comparadas con lo esperado según datos.sql.
  const [norte] = await sql`select id from sedes_mineras where nombre = 'QA-SIG645 Sede Norte'`;
  const [sedeSm] = await sql`select s.id from sedes_mineras s join programas p on p.id = s.programa_id where p.codigo = 'SM' limit 1`;
  async function filas(filtros: Record<string, unknown>) {
    const r = await mario.request.post(`${API}/exportaciones`, { data: { agenteId: dosimetria, filtros } });
    if (r.status() !== 202) return { status: r.status(), mensaje: (await r.json()).message };
    const { id } = await r.json();
    for (let i = 0; i < 40; i++) {
      const [e] = await sql`select estado, filas from exportaciones_excel where id = ${id}`;
      if (e.estado === 'lista' || e.estado === 'error') return { status: 202, filas: e.filas, estado: e.estado };
      await mario.waitForTimeout(500);
    }
    return { status: 202, estado: 'sin terminar' };
  }
  const casos: [string, Record<string, unknown>, number | null][] = [
    ['Sin filtros (solo aprobadas por defecto)', {}, 5],
    ['Aprobada + Observada', { estados: ['aprobada', 'observado'] }, 7],
    ['Todos los estados con borrador', { estados: ['aprobada', 'observado', 'borrador'] }, 8],
    ['Sede Sur, aprobadas', { sedeId: '__SUR__' }, 2],
    ['Monitorista «luis perez» sin tildes ni mayúsculas, aprobadas', { monitorista: 'luis perez' }, 4],
    ['Fecha 2026-10-20 a 2026-10-27 (inclusive), aprobadas', { fechaDesde: '2026-10-20', fechaHasta: '2026-10-27' }, 2],
    ['Desde posterior a hasta', { fechaDesde: '2026-11-05', fechaHasta: '2026-10-01' }, null],
    ['Fecha con formato inválido', { fechaDesde: '05/11/2026' }, null],
    ['Estado inexistente', { estados: ['inventado'] }, null],
    ['Sede de otro espacio (SM)', { sedeId: sedeSm?.id ?? '00000000-0000-4000-8000-000000000000' }, null],
  ];
  const [sur] = await sql`select id from sedes_mineras where nombre = 'QA-SIG645 Sede Sur'`;
  ev.ca3Combinaciones = [];
  for (const [nombre, f, esperado] of casos) {
    if (f.sedeId === '__SUR__') f.sedeId = sur.id;
    const r = await filas(f);
    ev.ca3Combinaciones.push({ caso: nombre, esperado: esperado ?? '400', obtenido: r });
    if (esperado === null) expect(r.status).toBe(400); else expect(r).toMatchObject({ estado: 'lista', filas: esperado });
  }
  void norte;
});

test('Permisos y aislamiento', async ({ browser }) => {
  const elena = await entrar(browser, 'minsur.higienista@local.test');
  const sofia = await entrar(browser, 'minsur.soporte@local.test');
  const pablo = await entrar(browser, 'sm.admin@local.test');
  const anon = await browser.newContext();
  const st = async (p: Page | null, url: string, method = 'GET') => (p ? await p.request.fetch(url, { method }) : await anon.request.fetch(url, { method })).status();
  const url = `${API}/exportaciones/${exportDosimetria}/descargar`;
  ev.permisos = {
    sinSesion: { opciones: await st(null, `${API}/exportacion/opciones`), descargar: await st(null, url) },
    supervisora_Elena: { opciones: await st(elena, `${API}/exportacion/opciones`), descargar: await st(elena, url) },
    soporte_Sofia: { opciones: await st(sofia, `${API}/exportacion/opciones`) },
    otroEspacio_Pablo_SM: { descargarExportDeMinsur: await st(pablo, url), columnasAgenteMinsur: await st(pablo, `${API}/columnas/${dosimetria}`) },
  };
  expect(ev.permisos.sinSesion.descargar).toBe(401);
  expect([403, 404]).toContain(ev.permisos.otroEspacio_Pablo_SM.descargarExportDeMinsur);
  await mario.goto(PAGINA);
  await expect(mario.getByRole('button', { name: 'Generar Excel' })).toBeVisible({ timeout: 60_000 });
  ev.monitoristasEnDesplegable = (await mario.locator('#exp-monitorista option').allInnerTexts()).map((t) => t.trim());
  for (const p of [elena, sofia, pablo]) await p.context().close();
  await anon.close();
});
