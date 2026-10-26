import { expect, request, test, type APIRequestContext } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// SIG-823 · HU-14: cobertura y cadencia insuficientes, contra la API real de SIGMA local.
// Archivos sintéticos de Crowcon (H2S, 22/10/2026), en ./csv:
//   cadencia10 y pantalla: una lectura cada 10 min durante 4 h · corto: cada 5 min durante 45 min
//   dos_horas: cada 5 min durante 2 h · turno: cada 5 min durante 7 h
const API = 'http://localhost:3001';
const WEB = 'http://localhost:3002';
const RUTA = 'monitoreo/analisis-datos';
const CSV = join(__dirname, 'csv');
const CLAVE = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8')
  .match(/const password = '([^']+)'/)![1];
const archivo = (n: string) => ({ name: `QA_SIG823_${n}.csv`, mimeType: 'text/csv', buffer: readFileSync(join(CSV, `QA_SIG823_${n}.csv`)) });
const equipo = (n: string) => `Crowcon · QA_SIG823_${n}`;

let elena: APIRequestContext; // supervisor (higienista)

async function sesion(email: string, ip: string) {
  const ctx = await request.newContext({ baseURL: API, extraHTTPHeaders: { 'X-Forwarded-For': ip } });
  expect((await ctx.post('auth/login', { data: { email, password: CLAVE } })).status()).toBeLessThan(300);
  return ctx;
}
async function importacionesQa() {
  const r = await (await elena.get(`${RUTA}/resumen`)).json();
  return (r.importaciones as Array<{ id: string; nombreArchivo: string }>).filter((i) => i.nombreArchivo.startsWith('QA_SIG823_'));
}
async function limpiar() {
  for (const i of await importacionesQa()) await elena.delete(`${RUTA}/importaciones/${i.id}`);
}
async function importar(n: string, extra: Record<string, string> = {}) {
  return elena.post(`${RUTA}/importar-lote`, { multipart: { archivos: archivo(n), ...extra } });
}
async function serie(n: string) {
  const r = await elena.get(`${RUTA}/serie`, { params: { equipo: equipo(n), gas: 'H2S' } });
  expect(r.status()).toBe(200);
  return r.json();
}

test.describe.serial('HU-14 · cobertura y cadencia insuficientes', () => {
  test.beforeAll(async () => {
    elena = await sesion('minsur.higienista@local.test', '203.0.113.91');
    await limpiar();
  });
  test.afterAll(async () => {
    await limpiar();
    await elena?.dispose();
  });

  test('CA 2: la revisión previa detecta una lectura cada 10 min (máximo 5) sin guardar nada', async () => {
    const r = await importar('cadencia10', { previsualizar: 'true' });
    expect(r.status()).toBe(200);
    const rev = await r.json();
    test.info().annotations.push({ type: 'revisión', description: JSON.stringify(rev) });
    expect(rev.requiereConfirmacion).toBe(true);
    expect(rev.advertencias[0]).toMatchObject({ archivo: 'QA_SIG823_cadencia10.csv', gas: 'H2S', fecha: '2026-10-22', cadenciaMin: 10, cadenciaMaxMin: 5 });
    expect(await importacionesQa()).toHaveLength(0);
  });

  test('CA 2: sin confirmar, la importación responde 409 y no escribe en la base', async () => {
    const r = await importar('cadencia10');
    const cuerpo = await r.json();
    test.info().annotations.push({ type: 'respuesta', description: `${r.status()} · ${cuerpo.code} · ${cuerpo.message}` });
    expect(r.status()).toBe(409);
    expect(cuerpo.code).toBe('CADENCIA_REQUIERE_CONFIRMACION');
    expect(await importacionesQa()).toHaveLength(0);
  });

  test('CA 2: «Importar de todos modos» (confirmarCadencia) guarda el archivo', async () => {
    const r = await importar('cadencia10', { confirmarCadencia: 'true' });
    expect(r.status()).toBe(201);
    expect((await importacionesQa()).map((i) => i.nombreArchivo)).toEqual(['QA_SIG823_cadencia10.csv']);
  });

  test('CA 2: un archivo con lecturas cada 5 min no pide confirmación', async () => {
    const rev = await (await importar('dos_horas', { previsualizar: 'true' })).json();
    expect(rev.requiereConfirmacion).toBe(false);
    for (const n of ['corto', 'dos_horas', 'turno']) expect((await importar(n)).status()).toBe(201);
  });

  test('CA 1: con 45 min medidos (mínimo 60) no se muestran STEL ni TWA y se explica el motivo; las lecturas se conservan', async () => {
    const s = await serie('corto');
    test.info().annotations.push({ type: 'calidad', description: JSON.stringify(s.calidad) });
    expect(s.calidad.indicadoresDisponibles).toBe(false);
    expect(s.calidad.motivos[0]).toMatch(/Indicadores no disponibles: hay 45 min medidos .* se requieren al menos 60 min medidos/);
    expect(s.exposicion.stel).toBeNull();
    expect(s.exposicion.twa).toBeNull();
    expect(s.media15).toHaveLength(0);
    expect(s.acumulado).toHaveLength(0);
    expect(s.exposicion.pico.valor).toBe(3);
    expect(s.puntos.length).toBe(10);
  });

  test('CA 1: el registro de la jornada también muestra el motivo', async () => {
    const r = await elena.get(`${RUTA}/seguridad`, { params: { equipo: equipo('corto') } });
    expect(r.status()).toBe(200);
    const [jornada] = await r.json();
    const motivos = jornada.calidadPorGas.find((c: { gas: string }) => c.gas === 'H2S').calidad.motivos;
    test.info().annotations.push({ type: 'jornada', description: motivos.join(' | ') });
    expect(motivos.join(' ')).toMatch(/Indicadores no disponibles/);
  });

  test('CA 3: con 2 h medidas a 5 min, STEL es confiable y TWA (menos de 6 h) sale «no confiable»', async () => {
    const s = await serie('dos_horas');
    const { stel, twa } = s.exposicion;
    test.info().annotations.push({ type: 'exposición', description: `STEL ${stel.coberturaMin} min confiable=${stel.confiable} · TWA ${twa.coberturaMin} min confiable=${twa.confiable}` });
    expect(s.calidad.indicadoresDisponibles).toBe(true);
    expect(stel.confiable).toBe(true);
    expect(stel.coberturaMin).toBeGreaterThanOrEqual(10);
    expect(twa.confiable).toBe(false);
    expect(twa.coberturaMin).toBeLessThan(360);
  });

  test('CA 3: con 7 h medidas a 5 min, STEL y TWA son confiables y no hay motivos', async () => {
    const s = await serie('turno');
    expect(s.exposicion.stel.confiable).toBe(true);
    expect(s.exposicion.twa.confiable).toBe(true);
    expect(s.exposicion.twa.coberturaMin).toBeGreaterThanOrEqual(360);
    expect(s.calidad.motivos).toEqual([]);
  });

  test('CA 2 y CA 3: confirmar la cadencia lenta no borra la advertencia; STEL y TWA quedan «no confiables»', async () => {
    const s = await serie('cadencia10');
    test.info().annotations.push({ type: 'calidad', description: s.calidad.motivos.join(' | ') });
    expect(s.calidad.cadenciaMin).toBe(10);
    expect(s.calidad.cadenciaAdecuada).toBe(false);
    expect(s.calidad.motivos.join(' ')).toMatch(/Cadencia insuficiente: una lectura cada 10 min; el máximo aceptable configurado es 5 min/);
    expect(s.exposicion.stel?.confiable ?? false).toBe(false);
    expect(s.exposicion.twa?.confiable ?? false).toBe(false);
  });

  test('pantalla: advierte la cadencia antes de importar; «Cancelar» no guarda y «Importar de todos modos» sí; los indicadores llevan el motivo', async ({ page }) => {
    await page.goto(`${WEB}/login`);
    await page.locator('input[type="email"]').fill('minsur.higienista@local.test');
    await page.locator('input[type="password"]').fill(CLAVE);
    await page.getByRole('button', { name: /Ingresar al sistema/ }).click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 });
    await page.goto(`${WEB}/espacios/MINSUR/analisis-datos`);

    const enviar = async () => {
      await page.getByRole('button', { name: /^Enviar$/ }).click();
      await expect(page.getByText('Revisa la cadencia antes de importar')).toBeVisible({ timeout: 30_000 });
    };

    await page.getByRole('button', { name: /Subir archivos/ }).click();
    await page.getByRole('radio', { name: /Crowcon/ }).click();
    await page.locator('input[type="file"]').setInputFiles(join(CSV, 'QA_SIG823_pantalla.csv'));
    await expect(page.getByText('QA_SIG823_pantalla.csv').first()).toBeVisible();
    await enviar();
    await expect(page.getByRole('alert').filter({ hasText: 'una lectura cada 10 min' })).toBeVisible();
    await expect(page.getByText(/No se ha guardado ningún archivo/)).toBeVisible();
    await test.info().attach('aviso-cadencia', { body: await page.screenshot(), contentType: 'image/png' });

    // «Cancelar» vuelve a la lista de archivos sin guardar nada.
    await page.getByRole('button', { name: /^Cancelar$/ }).click();
    await expect(page.getByText('Revisa la cadencia antes de importar')).toBeHidden();
    await expect(page.getByText('QA_SIG823_pantalla.csv').first()).toBeVisible();
    expect((await importacionesQa()).some((i) => i.nombreArchivo === 'QA_SIG823_pantalla.csv')).toBe(false);

    await enviar();
    await page.getByRole('button', { name: /Importar de todos modos/ }).click();
    await expect.poll(async () => (await importacionesQa()).some((i) => i.nombreArchivo === 'QA_SIG823_pantalla.csv'), { timeout: 30_000 }).toBe(true);

    await page.getByLabel('Equipo').selectOption(equipo('pantalla'));
    const aviso = page.getByText(/Cadencia insuficiente: una lectura cada 10 min/).first();
    await expect(aviso).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/No confiable: mínimo/).first()).toBeVisible();
    await aviso.scrollIntoViewIfNeeded();
    await test.info().attach('indicadores-no-confiables', { body: await page.screenshot(), contentType: 'image/png' });

    await page.getByLabel('Equipo').selectOption(equipo('corto'));
    const motivo = page.getByText(/Indicadores no disponibles: hay 45 min medidos/).first();
    await expect(motivo).toBeVisible({ timeout: 30_000 });
    await motivo.scrollIntoViewIfNeeded();
    await test.info().attach('indicadores-no-disponibles', { body: await page.screenshot(), contentType: 'image/png' });
  });
});
