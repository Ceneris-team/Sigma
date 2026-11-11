// SIG-818 · HT-88: la importación sigue funcionando de punta a punta tras el refactor.
// Pantalla real (Next) + API real (Nest) + base local. Datos de sembrar.cjs; clave en QA_HT88_CLAVE.
//
//   CP-113 · Blackline (lote completo) y Crowcon (CSV) se importan desde «Análisis de gases»
//            con el parser de su fabricante; la cobertura, la serie y el cruce del límite
//            salen como antes, y el lote incompleto se rechaza con el mismo mensaje.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const requerir = createRequire(path.join(backend, 'package.json'));
const ExcelJS = requerir('exceljs');
requerir('dotenv').config({ path: path.join(backend, '.env'), quiet: true });
const sql = requerir('postgres')(process.env.DATABASE_URL, { max: 1, onnotice() {} });

const CLAVE = process.env.QA_HT88_CLAVE;
const SALIDA = process.env.QA_HT88_SALIDA;
const ESPACIO = 'QA88A';
const API = '/api/monitoreo/analisis-datos';
const PANTALLA = `/espacios/${ESPACIO}/analisis-datos`;
const DIA = '2026-08-24';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const RECHAZO =
  'No se importó nada: al equipo BL-QA88-SOLO le falta Device Log (DeviceLog.xlsx), Device Report (DATA <n.º de serie>.xlsx).';

test.afterAll(async () => {
  await sql.end();
});

async function entrar(page) {
  await page.goto('/login');
  await page.getByPlaceholder('usuario@sigma.pe').fill('admin.a@qa88.test');
  await page.locator('input[type="password"]').fill(CLAVE);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 });
}

/** O₂ cada 5 min de 06:00 a 07:00 y una caída que toca exactamente 19.5 a las 06:39:14. */
function lecturasO2() {
  const filas = [];
  for (let m = 0; m <= 60; m += 5) filas.push([`${DIA} 06:${String(m).padStart(2, '0')}:00`.replace('06:60', '07:00'), 20.9]);
  filas.push([`${DIA} 06:39:14`, 19.5], [`${DIA} 06:39:28`, 19.7]);
  return filas.sort((a, b) => a[0].localeCompare(b[0]));
}

async function libro(nombre, encabezado, filas) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Export');
  ws.addRow(encabezado);
  for (const f of filas) ws.addRow(f);
  return { name: nombre, mimeType: XLSX, buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
}

const stel = (serie) =>
  libro('STEL.xlsx', ['Date/Time', 'Device ID', 'Sensor Type', 'Sensor Reading', 'Units'],
    lecturasO2().map(([t, v]) => [t, serie, 'O2', v, '%vol']));
const deviceLog = (serie) =>
  libro('DeviceLog.xlsx', ['Date/Time', 'Device ID', 'Event Type', 'Sensor 1 Type', 'Sensor 1 Reading', 'Sensor 1 Unit'],
    lecturasO2().map(([t, v]) => [t, serie, v <= 19.5 ? 'High threshold detected' : 'Location', 'O2', v, '%vol']));
const deviceReport = (serie) =>
  libro(`DATA ${serie}.xlsx`, ['User_DateTime', 'Unit_ID', 'Sensor_1_Gas', 'Sensor_1_Reading', 'Sensor_1_Unit'],
    lecturasO2().map(([t, v]) => [t, serie, 'O2', v, '%vol']));
const promedio = (serie) =>
  libro('PROMEDIO.xlsx',
    ['Device ID', 'Date/Time', 'Sensor Type', 'Promedio de Sensor Reading', 'Promedio de Low Limit', 'Promedio de High Limit', 'Unit'],
    [[serie, `${DIA} 06:39:00`, 'O2', 19.7, 19.5, 25, '%vol']]);

function csvCrowcon() {
  const filas = ['Time,O2 (%vol)'];
  for (let m = 0; m <= 30; m++) filas.push(`24/08/2026 08:${String(m).padStart(2, '0')}:00,${m === 15 ? '19.5' : '20.8'}`);
  return { name: 'turno-crowcon.csv', mimeType: 'text/csv', buffer: Buffer.from(filas.join('\r\n')) };
}

async function abrirModal(page, marca, archivos) {
  await page.goto(PANTALLA);
  await page.getByRole('button', { name: 'Subir archivos' }).first().click();
  const dialogo = page.getByRole('dialog');
  await dialogo.getByRole('radio', { name: new RegExp(marca) }).click();
  await dialogo.locator('input[type=file]').setInputFiles(archivos);
  return dialogo;
}
const enviar = (d) => d.getByRole('button', { name: 'Enviar', exact: true });
const programa = async () => (await sql`SELECT id FROM programas WHERE codigo = ${ESPACIO}`)[0].id;
const get = async (page, ruta) => {
  const r = await page.request.get(`${API}${ruta}`, { headers: { 'X-Programa': ESPACIO } });
  expect(r.status(), ruta).toBe(200);
  return r.json();
};

test.describe.serial('CP-113 · HT-88 · importación de punta a punta con el registro de parsers', () => {
  test('Blackline: el lote completo entra por su parser, registra la marca y deja la cobertura completa', async ({ page }) => {
    await entrar(page);
    const serie = 'BL-QA88';
    const d = await abrirModal(page, 'Blackline', [await stel(serie), await deviceLog(serie), await deviceReport(serie), await promedio(serie)]);
    await enviar(d).click();
    // Serie desconocida: se ofrece el alta una sola vez aunque llegue en tres exports.
    await expect(d.getByRole('checkbox')).toHaveCount(1, { timeout: 30_000 });
    await d.getByRole('checkbox').check();
    await enviar(d).click();
    await expect(d).toBeHidden({ timeout: 60_000 });
    await page.screenshot({ path: `${SALIDA}/EV-CP-113_blackline-importado.png`, fullPage: true });

    const p = await programa();
    const archivos = await sql`SELECT origen, tipo_export FROM gas_importaciones WHERE programa_id = ${p} AND tipo_export IS NOT NULL ORDER BY tipo_export`;
    expect(archivos).toEqual([
      { origen: 'blackline', tipo_export: 'device-log' },
      { origen: 'blackline', tipo_export: 'device-report' },
      { origen: 'blackline', tipo_export: 'largo' },
      { origen: 'blackline', tipo_export: 'pivot-promedio' },
    ]);
    const [equipo] = await sql`SELECT marca FROM equipos WHERE programa_id = ${p} AND numero_serie = ${serie}`;
    expect(equipo.marca).toBe('Blackline');
    // Los tres exports traen las mismas 15 lecturas: el hash las fusiona.
    const [{ n }] = await sql`SELECT count(*)::int n FROM gas_lecturas WHERE programa_id = ${p} AND equipo = ${serie}`;
    expect(n).toBe(15);

    const cobertura = await get(page, '/cobertura');
    expect(cobertura).toEqual({
      origen: 'blackline',
      cubierto: ['lecturas', 'eventos', 'exposicion', 'limites'],
      falta: [],
      jornadasIncompletas: [],
    });
  });

  test('Blackline: la lectura que toca 19.5 cuenta como fuera de límite en la serie, el estado y las alarmas', async ({ page }) => {
    await entrar(page);
    const serie = await get(page, `/serie?equipo=BL-QA88&gas=O2&desde=${DIA}&hasta=${DIA}`);
    expect(serie.origen).toBe('blackline');
    expect(serie.cadenciaMin).toBe(5);
    expect(serie.horas.filter((h) => h.fueraLimite).map((h) => h.hora)).toEqual([`${DIA}T06:00:00`]);
    const estado = await get(page, `/estado-gases?equipo=BL-QA88&desde=${DIA}&hasta=${DIA}`);
    expect(estado).toEqual([expect.objectContaining({ gas: 'O2', horasFuera: 1, minimo: { valor: 19.5, hora: `${DIA}T06:39:14` } })]);
    const alarmas = await get(page, `/alarmas?equipo=BL-QA88&desde=${DIA}T06:00&hasta=${DIA}T07:00`);
    expect(alarmas.alarmas.map((a) => [a.inicio, a.fin, a.sentido, a.umbral])).toEqual([[`${DIA}T06:39:14`, `${DIA}T06:39:28`, 'bajo', 19.5]]);

    await page.goto(`${PANTALLA}?equipo=BL-QA88&gas=O2&desde=${DIA}&hasta=${DIA}`);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${SALIDA}/EV-CP-113_serie-blackline.png`, fullPage: true });
  });

  test('Crowcon: el CSV pasa por su parser, pide el detector y queda con su marca', async ({ page }) => {
    await entrar(page);
    const d = await abrirModal(page, 'Crowcon', [csvCrowcon()]);
    await enviar(d).click();
    await expect(d.getByRole('heading', { name: 'Identifica los detectores' })).toBeVisible({ timeout: 30_000 });
    await d.getByRole('combobox').selectOption('nuevo');
    await d.getByRole('textbox', { name: 'Número de serie del detector Crowcon' }).fill('CW-QA88');
    await page.screenshot({ path: `${SALIDA}/EV-CP-113_crowcon-identificar.png`, fullPage: true });
    await enviar(d).click();
    await expect(d).toBeHidden({ timeout: 60_000 });

    const p = await programa();
    const [equipo] = await sql`SELECT marca FROM equipos WHERE programa_id = ${p} AND numero_serie = 'CW-QA88'`;
    expect(equipo.marca).toBe('Crowcon');
    const origenes = await sql`SELECT DISTINCT origen FROM gas_lecturas WHERE programa_id = ${p} AND equipo = 'CW-QA88'`;
    expect(origenes).toEqual([{ origen: 'crowcon' }]);
    const serie = await get(page, `/serie?equipo=CW-QA88&gas=O2&desde=${DIA}&hasta=${DIA}`);
    expect(serie.origen).toBe('crowcon');
    expect(serie.puntosTotales).toBe(31);
    expect(serie.horas.filter((h) => h.fueraLimite).map((h) => h.hora)).toEqual([`${DIA}T08:00:00`]);
    // Mezclado con Blackline, la cobertura se sigue juzgando con Blackline.
    expect((await get(page, '/cobertura')).origen).toBe('blackline');
  });

  test('Error: el STEL solo no se puede enviar desde la pantalla y el API lo rechaza con el mismo mensaje', async ({ page }) => {
    await entrar(page);
    const p = await programa();
    const [{ antes }] = await sql`SELECT count(*)::int antes FROM gas_importaciones WHERE programa_id = ${p}`;
    const archivo = await stel('BL-QA88-SOLO');
    // Primera barrera, en la pantalla: Enviar queda deshabilitado y dice qué falta.
    const d = await abrirModal(page, 'Blackline', [archivo]);
    await expect(enviar(d)).toBeDisabled({ timeout: 30_000 });
    await expect(enviar(d)).toHaveAttribute('title', /Adjunta primero: .*Device Log.*Device Report/);
    await page.screenshot({ path: `${SALIDA}/EV-CP-113_rechazo-lote-incompleto.png`, fullPage: true });
    // Segunda barrera, en el API real (quien evita la pantalla): 400 con el mensaje de siempre.
    const f = new FormData();
    f.append('archivos', new File([archivo.buffer], archivo.name, { type: archivo.mimeType }));
    const r = await page.request.post(`${API}/importar-lote`, { multipart: f, headers: { 'X-Programa': ESPACIO } });
    expect(r.status()).toBe(400);
    expect((await r.json()).message).toContain(RECHAZO);
    const [{ despues }] = await sql`SELECT count(*)::int despues FROM gas_importaciones WHERE programa_id = ${p}`;
    expect(despues).toBe(antes);
    const [{ n }] = await sql`SELECT count(*)::int n FROM equipos WHERE numero_serie = 'BL-QA88-SOLO'`;
    expect(n).toBe(0);
  });
});
