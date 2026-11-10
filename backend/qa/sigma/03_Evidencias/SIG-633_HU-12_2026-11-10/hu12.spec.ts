import { expect, test, type Browser, type Page } from '@playwright/test';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';

// SIG-633 · HU-12: pantalla de Configuración del módulo de gases, contra la pantalla y la API reales de SIGMA local (MINSUR).
const WEB = 'http://localhost:3002';
const API = 'http://localhost:3001/monitoreo/analisis-datos';
const MODULO = `${WEB}/espacios/MINSUR/analisis-datos`;
const CONFIG = `${MODULO}/configuracion`;
const OUT = __dirname + '/out';
const req = createRequire('C:/Proyectos/Sigma/backend/');
const env = readFileSync('C:/Proyectos/Sigma/backend/.env', 'utf8');
const sql = req('postgres')(env.match(/^DATABASE_URL=(.+)$/m)![1].trim(), { max: 1, onnotice: () => {} });
const CLAVE = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8').match(/const password = '([^']+)'/)![1];
const ARCHIVO = 'QA_SIG-633_deriva_so2.csv';
const SERIE = 'CW-QA-SIG633';
// SO2 cada minuto con 4 lecturas bajo cero: -0.1, -0.3, -0.6 y -1.2 ppm.
const VALORES = [0.4, -0.1, 0.2, -0.3, 0.5, -0.6, 0.3, -1.2, 0.6, 0.2];
const CSV = '\ufeffTime,SO2 (ppm)\r\n' + VALORES.map((v, i) => `05/11/2026 08:${String(i).padStart(2, '0')}:00,${v}`).join('\r\n') + '\r\n';
const ev: Record<string, any> = {};

let ip = 230;
async function entrar(browser: Browser, email: string) {
  ip += 1;
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, extraHTTPHeaders: { 'X-Forwarded-For': `203.0.113.${ip}` } });
  const page = await ctx.newPage();
  await page.goto(`${WEB}/login`);
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(CLAVE);
  await page.getByRole('button', { name: /Ingresar al sistema/ }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 });
  return page;
}
async function foto(p: Page, n: string) { await p.waitForTimeout(600); await p.screenshot({ path: `${OUT}/${n}.png`, fullPage: false }); }
const tab = (p: Page, nombre: string) => p.getByRole('tablist', { name: 'Secciones de la configuración' }).getByRole('tab', { name: nombre });

test.describe.configure({ mode: 'serial' });
let mario: Page;
let elena: Page;
let toleranciaInicial = 0;
test.beforeAll(async ({ browser }) => {
  mario = await entrar(browser, 'minsur.admin@local.test');
  elena = await entrar(browser, 'minsur.higienista@local.test');
  // Datos: un detector Crowcon con deriva de cero en SO2 (se reimporta igual si ya estaba).
  const ya = await sql`select count(*)::int n from gas_importaciones where nombre_archivo = ${ARCHIVO}`;
  if (ya[0].n === 0) {
    const r = await mario.request.post(`${API}/importar`, { multipart: {
      archivo: { name: ARCHIVO, mimeType: 'text/csv', buffer: Buffer.from(CSV, 'utf8') },
      detectores: JSON.stringify([{ clave: 'archivo:0', numeroSerie: SERIE, registrar: true }]),
      confirmarCadencia: 'true',
    } });
    ev.importacion = { status: r.status() };
    expect(r.status()).toBe(201);
  }
  const [u] = await sql`select tolerancia_deriva from gas_umbrales where programa_id = 'be693524-66db-4d6a-b003-4207339cd023' and gas = 'SO2'`;
  toleranciaInicial = Number(u.tolerancia_deriva);
  ev.toleranciaInicialSO2 = toleranciaInicial;
});
test.afterAll(async () => { writeFileSync(`${OUT}/EV-HU12_resultados.json`, JSON.stringify(ev, null, 2)); await sql.end(); });

test('CA1: la pantalla de Configuración solo es visible y utilizable con gases_configurar', async () => {
  // Con permiso: botón en la vista del módulo y la pantalla carga.
  await mario.goto(MODULO);
  await expect(mario.getByRole('button', { name: /Actualizar/ })).toBeVisible({ timeout: 60_000 });
  const botonMario = mario.getByRole('link', { name: 'Configuración', exact: true });
  await expect(botonMario).toBeVisible();
  await botonMario.click();
  await expect(mario.getByRole('heading', { name: 'Configuración de gases' })).toBeVisible({ timeout: 60_000 });
  await expect(tab(mario, 'Norma y límites')).toHaveAttribute('aria-selected', 'true');
  ev.ca1 = { conPermiso: { boton: true, pantalla: 'carga', pestanas: await mario.getByRole('tablist', { name: 'Secciones de la configuración' }).getByRole('tab').allInnerTexts() } };
  await foto(mario, 'EV-HU12-01_configuracion-norma');

  // Sin permiso: no hay botón, la URL directa no muestra nada y el API responde 403.
  await elena.goto(MODULO);
  await expect(elena.getByRole('button', { name: /Actualizar/ })).toBeVisible({ timeout: 60_000 });
  await elena.waitForTimeout(1500);
  ev.ca1.sinPermiso = { botonesConfiguracion: await elena.getByRole('link', { name: /Configuraci[oó]n|Configurar límites/ }).count() };
  await elena.goto(CONFIG);
  await expect(elena.getByText(/Esta pantalla es solo para quien configura el módulo de gases/)).toBeVisible({ timeout: 60_000 });
  ev.ca1.sinPermiso.pestanas = await elena.getByRole('tablist', { name: 'Secciones de la configuración' }).count();
  const api = async (p: Page, ruta: string, metodo = 'GET', data?: unknown) => (await p.request.fetch(`${API}${ruta}`, { method: metodo, data })).status();
  const so2 = (await (await mario.request.get(`${API}/resumen`)).json()).umbrales.find((u: any) => u.gas === 'SO2');
  ev.ca1.sinPermiso.api = {
    historial: await api(elena, '/configuracion/historial'),
    deriva: await api(elena, '/configuracion/deriva'),
    guardarUmbral: await api(elena, '/umbrales/SO2', 'PUT', { ...so2, equipo: undefined, norma: undefined, gas: undefined, unidad: undefined }),
  };
  ev.ca1.sinSesion = { historial: (await (await elena.context().browser()!.newContext()).request.get(`${API}/configuracion/historial`)).status() };
  await foto(elena, 'EV-HU12-02_sin-permiso');
  expect(ev.ca1.sinPermiso).toEqual({ botonesConfiguracion: 0, pestanas: 0, api: { historial: 403, deriva: 403, guardarUmbral: 403 } });
  expect(ev.ca1.sinSesion.historial).toBe(401);

  // La vista del cliente ya no carga los parámetros técnicos.
  await elena.goto(MODULO);
  await expect(elena.getByRole('button', { name: /Actualizar/ })).toBeVisible({ timeout: 60_000 });
  await elena.waitForTimeout(2500);
  ev.ca1.vistaCliente = {
    compararOrigenes: await elena.getByRole('button', { name: /Comparar orígenes/ }).count(),
    pestanaLimitesEquipo: await elena.getByRole('tab', { name: 'Los que trae el equipo' }).count(),
    editarLimites: await elena.getByRole('button', { name: /Configurar límites|Editar límites/ }).count(),
  };
  expect(ev.ca1.vistaCliente).toEqual({ compararOrigenes: 0, pestanaLimitesEquipo: 0, editarLimites: 0 });
});

test('CA2: incluye la norma, los límites del equipo, la comparación de orígenes y la deriva de cero', async () => {
  await mario.goto(CONFIG);
  await expect(mario.getByRole('heading', { name: 'Configuración de gases' })).toBeVisible({ timeout: 60_000 });
  // Norma: el editor de los vigentes por gas.
  await mario.getByRole('group', { name: 'Gas' }).getByRole('button', { name: /SO/ }).click();
  await mario.getByRole('button', { name: 'Editar límites' }).click();
  ev.ca2 = { norma: { campos: await mario.locator('label').filter({ has: mario.locator('input[type="number"]') }).evaluateAll((ls) => ls.map((l) => (l.firstChild?.textContent ?? '').trim())) } };
  await foto(mario, 'EV-HU12-03_editor-norma');
  await mario.getByRole('button', { name: 'Cancelar' }).click();
  // Límites del equipo.
  await tab(mario, 'Límites del equipo').click();
  await expect(mario.getByText('Límites que declara el equipo')).toBeVisible();
  ev.ca2.equipo = { filas: await mario.locator('tbody tr').count() };
  await foto(mario, 'EV-HU12-04_limites-equipo');
  // Comparar orígenes.
  await tab(mario, 'Comparar orígenes').click();
  await expect(tab(mario, 'Comparar orígenes')).toHaveAttribute('aria-selected', 'true');
  const selEquipo = mario.getByRole('combobox', { name: 'Equipo', exact: true });
  const selGas = mario.getByRole('combobox', { name: 'Gas', exact: true });
  const equipos = await selEquipo.locator('option').allInnerTexts();
  const conVarios = (await sql`select l.equipo, l.gas from gas_lectura_fuentes f join gas_lecturas l on l.id = f.lectura_id where l.programa_id = 'be693524-66db-4d6a-b003-4207339cd023' group by 1,2 order by count(distinct f.importacion_id) desc, count(*) desc limit 1`)[0];
  await selEquipo.selectOption(conVarios.equipo);
  await selGas.selectOption(conVarios.gas);
  const [resp] = await Promise.all([
    mario.waitForResponse((r) => r.url().includes('/serie?') && r.url().includes('comparar=1')),
    mario.getByRole('button', { name: 'Comparar orígenes' }).click(),
  ]);
  const serie = await resp.json();
  await expect(mario.getByRole('heading', { name: /^Comparar orígenes/ }).last()).toBeVisible({ timeout: 60_000 });
  ev.ca2_fuentes = (serie.fuentes ?? []).map((f: any) => ({ archivo: f.nombreArchivo ?? f.archivo ?? f.importacionId, lecturas: f.lecturas, exclusivas: f.exclusivas }));
  ev.ca2.origenes = { equiposDisponibles: equipos.length, comparado: `${conVarios.equipo} · ${conVarios.gas}` };
  await foto(mario, 'EV-HU12-05_comparar-origenes');
  // Deriva de cero: el detector QA tiene 4 lecturas negativas de SO2.
  await tab(mario, 'Deriva de cero').click();
  const fila = mario.getByRole('row').filter({ hasText: SERIE });
  await expect(fila).toBeVisible({ timeout: 60_000 });
  ev.ca2.deriva = { filaConTolerancia0: (await fila.innerText()).replace(/\s+/g, ' ').trim() };
  await foto(mario, 'EV-HU12-06_deriva-cero');
});

test('CA2 y CA3: editar la tolerancia de deriva recalcula la detección y el cambio queda auditado', async () => {
  await mario.goto(`${CONFIG}?seccion=deriva`);
  const fila = mario.getByRole('row').filter({ hasText: SERIE });
  await expect(fila).toBeVisible({ timeout: 60_000 });
  const conDeriva = async () => Number((await fila.locator('td').nth(4).innerText()).trim());
  ev.ca3 = { antes: { tolerancia: toleranciaInicial, conDeriva: await conDeriva() } };
  const nueva = toleranciaInicial === 0.5 ? 0.25 : 0.5;
  const esperado = VALORES.filter((v) => v < -nueva).length;
  const campo = mario.getByLabel('Tolerancia de deriva de cero de SO₂');
  await campo.fill(String(nueva));
  const guardar = campo.locator('xpath=ancestor::div[1]').getByRole('button', { name: 'Guardar' });
  const t0 = new Date();
  await Promise.all([mario.waitForResponse((r) => r.url().endsWith('/umbrales/SO2') && r.request().method() === 'PUT'), guardar.click()]);
  await expect.poll(conDeriva, { timeout: 30_000 }).toBe(esperado);
  ev.ca3.despues = { tolerancia: nueva, conDeriva: await conDeriva(), esperado };
  await foto(mario, 'EV-HU12-07_tolerancia-guardada');

  // Auditoría en la base: quién, cuándo, IP y antes/después.
  const [a] = await sql`select a.created_at, a.ip_origen, a.datos_antes, a.datos_despues, u.email
    from auditoria_acciones a left join usuarios u on u.id = a.usuario_id
    where a.accion = 'gas_umbral.actualizar' and a.datos_despues->>'gas' = 'SO2' and a.created_at >= ${new Date(t0.getTime() - 2000)}
    order by a.created_at desc limit 1`;
  ev.ca3.auditoria = { quien: a.email, cuando: new Date(a.created_at).toISOString(), ip: a.ip_origen,
    toleranciaAntes: a.datos_antes.toleranciaDeriva, toleranciaDespues: a.datos_despues.toleranciaDeriva };
  expect(ev.ca3.auditoria).toMatchObject({ quien: 'minsur.admin@local.test', toleranciaAntes: toleranciaInicial, toleranciaDespues: nueva });

  // Historial en la pantalla.
  await tab(mario, 'Historial de cambios').click();
  const primero = mario.getByRole('tabpanel').locator('ol > li').first();
  await expect(primero).toContainText('Tolerancia de deriva de cero');
  ev.ca3.historialPantalla = (await primero.innerText()).replace(/\s+/g, ' ').trim();
  expect(ev.ca3.historialPantalla).toContain('Mario');
  await foto(mario, 'EV-HU12-08_historial');

  // La tabla de auditoría no admite borrar ni modificar.
  try { await sql`update auditoria_acciones set ip_origen = '0.0.0.0' where accion = 'gas_umbral.actualizar'`; ev.ca3.auditoriaInmutable = 'UPDATE aceptado'; }
  catch (e) { ev.ca3.auditoriaInmutable = (e as Error).message; }
  expect(ev.ca3.auditoriaInmutable).toMatch(/inmutable/);
  // Validación: tolerancia negativa rechazada por el API.
  const so2 = (await (await mario.request.get(`${API}/resumen`)).json()).umbrales.find((u: any) => u.gas === 'SO2');
  const { gas, unidad, equipo, norma, ...editables } = so2;
  void gas; void unidad; void equipo; void norma;
  ev.ca3.negativa = (await mario.request.put(`${API}/umbrales/SO2`, { data: { ...editables, toleranciaDeriva: -1 } })).status();
  expect(ev.ca3.negativa).toBe(400);
});
