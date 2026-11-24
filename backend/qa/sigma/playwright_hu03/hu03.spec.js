// SIG-819 · HU-03: HTTP real y pantalla, con la sesión real del login.
// Los datos salen de sembrar.cjs; la clave de prueba, de QA_HU03_CLAVE.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const requerir = createRequire(path.join(backend, 'package.json'));
const ExcelJS = requerir('exceljs');
requerir('dotenv').config({ path: path.join(backend, '.env'), quiet: true });
const sql = requerir('postgres')(process.env.DATABASE_URL, { max: 1, onnotice() {} });

const CLAVE = process.env.QA_HU03_CLAVE;
const SALIDA = process.env.QA_HU03_SALIDA;
const API = '/api/monitoreo/analisis-datos';
const PANTALLA = '/espacios/QA03A/analisis-datos';
const CSV = 'text/csv';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
let hora = 0;

test.afterAll(async () => { await sql.end(); });

async function entrar(page, email, destino = '/') {
  await page.goto('/login');
  await page.getByPlaceholder('usuario@sigma.pe').fill(email);
  await page.locator('input[type="password"]').fill(CLAVE);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 });
  if (destino !== '/') await page.goto(destino);
}

/** Cada CSV usa otras horas: si no, el hash lo tomaría como reimportación. */
function csv(nombre = 'turno.csv', pasoMin = 1) {
  hora += 1;
  const dia = String(1 + (hora % 28)).padStart(2, '0');
  const fila = (i) => {
    const m = i * pasoMin;
    return `${dia}/09/2026 ${String(6 + Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00,${i + 1}`;
  };
  return { name: nombre, mimeType: CSV, buffer: Buffer.from(['Time,SO2 (ppm)', ...[0, 1, 2, 3].map(fila)].join('\n')) };
}
async function blackline(serie) {
  hora += 1;
  const instante = `2026-08-${String(1 + (hora % 28)).padStart(2, '0')} 06:00:00`;
  const libro = async (nombre, encabezado) => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Export');
    ws.addRow(encabezado);
    ws.addRow([instante, serie, 'SO2', 1, 'ppm']);
    return { name: nombre, mimeType: XLSX, buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
  };
  return [
    await libro('STEL.xlsx', ['Date/Time', 'Device ID', 'Sensor Type', 'Sensor Reading', 'Sensor Units']),
    await libro('DeviceLog.xlsx', ['Date/Time', 'Device ID', 'Sensor 1 Type', 'Sensor 1 Reading', 'Sensor 1 Unit']),
    await libro('DATA.xlsx', ['User_DateTime', 'Unit_ID', 'Sensor_1_Gas', 'Sensor_1_Reading', 'Sensor_1_Unit']),
  ];
}
function formulario(archivos, extra = {}) {
  const f = new FormData();
  for (const a of archivos) f.append('archivos', new File([a.buffer], a.name, { type: a.mimeType }));
  for (const [k, v] of Object.entries(extra)) f.append(k, v);
  return f;
}
const revisar = (page, archivos) => page.request.post(`${API}/revisar-detectores`, { multipart: formulario(archivos) });
const importar = (page, archivos, detectores) => page.request.post(`${API}/importar-lote`,
  { multipart: formulario(archivos, detectores ? { detectores: JSON.stringify(detectores) } : {}) });

const programa = async (codigo = 'QA03A') => (await sql`SELECT id FROM programas WHERE codigo = ${codigo}`)[0].id;
const idEquipo = async (serie, codigo = 'QA03A') => (await sql`SELECT id FROM equipos WHERE programa_id = ${await programa(codigo)} AND numero_serie = ${serie}`)[0]?.id;
const lecturasDe = async (serie, codigo = 'QA03A') => (await sql`SELECT count(*)::int n FROM gas_lecturas WHERE programa_id = ${await programa(codigo)} AND equipo = ${serie}`)[0].n;
const hayEquipo = async (serie) => !!(await idEquipo(serie));

// HU-06 (f3ce0d7c): la importación dejó el modal del panel y vive en la pantalla Importar.
// El formulario es la sección «subir-archivos-titulo»; al importar bien vuelve al paso 1.
async function abrirModal(page, marca, archivos) {
  await page.goto(`${PANTALLA}/importar`);
  const formulario = page.locator('section[aria-labelledby="subir-archivos-titulo"]');
  await formulario.getByRole('radio', { name: new RegExp(marca) }).click();
  await formulario.locator('input[type=file]').setInputFiles(archivos);
  return formulario;
}
const enviar = (d) => d.getByRole('button', { name: 'Importar lote', exact: true });
const importado = (d) => expect(d.locator('#subir-archivos-titulo')).toHaveText('1 · Marca del detector', { timeout: 30_000 });
const foto = (page, nombre) => page.screenshot({ path: `${SALIDA}/${nombre}.png` });

test.describe('CP-078 · CA-01 en pantalla: elegir del catálogo', () => {
  test('pide el detector, bloquea Enviar y las lecturas quedan bajo la serie al recargar', async ({ page }) => {
    await entrar(page, 'gabinete.a@qa03.test');
    const d = await abrirModal(page, 'Crowcon', [csv('Crowcon jorge.csv')]);
    await enviar(d).click();
    await expect(d.getByRole('heading', { name: 'Identifica los detectores' })).toBeVisible({ timeout: 20_000 });
    await expect(enviar(d)).toBeDisabled();
    await expect(d.getByRole('combobox').getByRole('option', { name: /CW-100/ })).toHaveCount(1);
    await expect(d.getByRole('combobox').getByRole('option', { name: /CW-INACT|BL-100|BOMBA-1|CW-AJENO/ })).toHaveCount(0);
    await d.getByRole('combobox').selectOption({ label: 'CW-100 · Gas-Pro' });
    await foto(page, 'EV-CP-078_crowcon-elegir-catalogo');
    await enviar(d).click();
    await importado(d);
    expect(await lecturasDe('CW-100')).toBeGreaterThan(0);
    expect((await sql`SELECT count(*)::int n FROM gas_lecturas WHERE programa_id = ${await programa()} AND equipo ~* 'jorge|por identificar'`)[0].n).toBe(0);
    await page.goto(PANTALLA); // HU-06: las lecturas se ven en el panel, no en Importar
    // El selector de equipo es un <select> nativo: se elige la serie para ver sus lecturas.
    const selector = page.locator('select').filter({ has: page.locator('option[value="CW-100"]') }).first();
    await expect(selector).toHaveCount(1, { timeout: 20_000 });
    await selector.selectOption('CW-100');
    await page.waitForTimeout(1500);
    await foto(page, 'EV-CP-078_serie-tras-recargar');
  });
});

test.describe('CP-079 · CA-01 y CA-03 en pantalla: registrar la serie', () => {
  test('sin serie no deja enviar; con serie registra el equipo y las lecturas', async ({ page }) => {
    await entrar(page, 'gabinete.a@qa03.test');
    const d = await abrirModal(page, 'Crowcon', [csv()]);
    await enviar(d).click();
    await d.getByRole('combobox').selectOption('nuevo');
    await expect(enviar(d)).toBeDisabled();
    await d.getByRole('textbox', { name: 'Número de serie del detector Crowcon' }).fill('CW-PANTALLA');
    await foto(page, 'EV-CP-079_crowcon-registrar-serie');
    await enviar(d).click();
    await importado(d);
    expect(await hayEquipo('CW-PANTALLA')).toBe(true);
    expect(await lecturasDe('CW-PANTALLA')).toBeGreaterThan(0);
  });
});

test.describe('CP-080 · CA-02 en pantalla: Blackline conocido', () => {
  test('se importa sin pasar por la identificación', async ({ page }) => {
    await entrar(page, 'gabinete.a@qa03.test');
    const d = await abrirModal(page, 'Blackline', await blackline('BL-200'));
    await enviar(d).click();
    await importado(d);
    expect(await lecturasDe('BL-200')).toBeGreaterThan(0);
    await foto(page, 'EV-CP-080_blackline-sin-datos');
  });
});

test.describe('CP-081 · CA-03 en pantalla: Blackline desconocido', () => {
  test('ofrece el alta una vez; cancelar no crea nada', async ({ page }) => {
    await entrar(page, 'gabinete.a@qa03.test');
    const d = await abrirModal(page, 'Blackline', await blackline('BL-CANCELA'));
    await enviar(d).click();
    await expect(d.getByRole('checkbox')).toHaveCount(1, { timeout: 20_000 });
    await expect(enviar(d)).toBeDisabled();
    await foto(page, 'EV-CP-081_blackline-oferta-alta');
    await d.getByRole('button', { name: 'Volver a los archivos' }).click();
    await expect(d.locator('#subir-archivos-titulo')).toHaveText('2 · Archivos');
    expect(await hayEquipo('BL-CANCELA')).toBe(false);
    expect(await lecturasDe('BL-CANCELA')).toBe(0);
  });
  test('al confirmar registra el equipo y una segunda importación ya no pregunta', async ({ page }) => {
    await entrar(page, 'gabinete.a@qa03.test');
    let d = await abrirModal(page, 'Blackline', await blackline('BL-ALTA'));
    await enviar(d).click();
    await d.getByRole('checkbox').check();
    await enviar(d).click();
    await importado(d);
    expect(await hayEquipo('BL-ALTA')).toBe(true);
    d = await abrirModal(page, 'Blackline', await blackline('BL-ALTA'));
    await enviar(d).click();
    await importado(d);
  });
});

test.describe('CP-082 · casos no resolubles en pantalla', () => {
  test('una serie inactiva avisa, no ofrece el alta y deja Enviar bloqueado', async ({ page }) => {
    await entrar(page, 'gabinete.a@qa03.test');
    const d = await abrirModal(page, 'Blackline', await blackline('BL-INACT'));
    await enviar(d).click();
    await expect(d.getByRole('alert')).toContainText('inactivo o tiene otra marca', { timeout: 20_000 });
    await expect(d.getByRole('checkbox')).toHaveCount(0);
    await expect(enviar(d)).toBeDisabled();
    await foto(page, 'EV-CP-082_serie-inactiva');
  });
  test('la serie de otro instrumento se explica antes de ofrecer un alta imposible', async ({ page }) => {
    test.fail(true, 'DEF-15 abierto: la pantalla ofrece un alta que el servidor siempre rechaza');
    await entrar(page, 'gabinete.a@qa03.test');
    const d = await abrirModal(page, 'Blackline', await blackline('BOMBA-1'));
    await enviar(d).click();
    await page.waitForTimeout(3000);
    await foto(page, 'EV-CP-082_serie-otro-instrumento');
    await expect(d.getByRole('checkbox')).toHaveCount(0);
  });
  test('el mensaje del servidor llega a la persona si el alta no procede', async ({ page }) => {
    await entrar(page, 'gabinete.a@qa03.test');
    const d = await abrirModal(page, 'Blackline', await blackline('BOMBA-1'));
    await enviar(d).click();
    await d.getByRole('checkbox').check({ timeout: 10_000 }).catch(() => {});
    if (await enviar(d).isEnabled()) await enviar(d).click();
    await page.waitForTimeout(5000);
    await foto(page, 'EV-CP-082_error-otro-instrumento');
    await expect(page.getByText(/no está disponible|ya pertenece a otro equipo/).first()).toBeVisible();
    expect(await lecturasDe('BOMBA-1')).toBe(0);
  });
});

test.describe('CP-083 · la confirmación de cadencia conserva el detector', () => {
  test('Crowcon cada 60 min: el aviso muestra la serie y al importar la conserva', async ({ page }) => {
    await entrar(page, 'gabinete.a@qa03.test');
    const d = await abrirModal(page, 'Crowcon', [csv('lento.csv', 60)]);
    await enviar(d).click();
    await d.getByRole('combobox').selectOption({ label: 'CW-200 · Gas-Pro' });
    await enviar(d).click();
    await expect(d.getByRole('heading', { name: 'Revisa la cadencia antes de importar' })).toBeVisible({ timeout: 20_000 });
    await expect(d.getByRole('alert')).toContainText('CW-200');
    await foto(page, 'EV-CP-083_cadencia-con-serie');
    await d.getByRole('button', { name: 'Importar de todos modos' }).click();
    await importado(d);
    expect(await lecturasDe('CW-200')).toBeGreaterThan(0);
  });
});

test.describe('CP-084 · permisos y aislamiento por HTTP real', () => {
  test('sin sesión responde 401 en revisar e importar', async ({ request }) => {
    expect((await request.post(`${API}/revisar-detectores`, { multipart: formulario([csv()]) })).status()).toBe(401);
    expect((await request.post(`${API}/importar-lote`, { multipart: formulario([csv()]) })).status()).toBe(401);
  });
  test('un rol sin campo.fichas_revisar recibe 403', async ({ page }) => {
    await entrar(page, 'monitor.a@qa03.test');
    expect((await revisar(page, [csv()])).status()).toBe(403);
    expect((await importar(page, [csv()], [{ clave: 'archivo:0', numeroSerie: 'CW-NO', registrar: true }])).status()).toBe(403);
    expect(await hayEquipo('CW-NO')).toBe(false);
  });
  test('un espacio sin el módulo recibe 403', async ({ page }) => {
    await entrar(page, 'admin.b@qa03.test');
    expect((await revisar(page, [csv()])).status()).toBe(403);
  });
  test('un rol con el módulo oculto recibe 403', async ({ page }) => {
    await entrar(page, 'admin.c@qa03.test');
    expect((await revisar(page, [csv()])).status()).toBe(403);
  });
  test('un detector de otro espacio no aparece y su UUID se rechaza con 400', async ({ page }) => {
    await entrar(page, 'gabinete.a@qa03.test');
    const r = await (await revisar(page, [csv()])).json();
    expect(r.catalogo.map((c) => c.numeroSerie)).not.toContain('CW-AJENO');
    const ajeno = await idEquipo('CW-AJENO', 'QA03D');
    expect((await importar(page, [csv()], [{ clave: 'archivo:0', equipoId: ajeno }])).status()).toBe(400);
    expect(await lecturasDe('CW-AJENO')).toBe(0);
    expect(await lecturasDe('CW-AJENO', 'QA03D')).toBe(0);
  });
  test('los códigos de error llegan por HTTP: 409 sin elección, 400 con selección inválida', async ({ page }) => {
    await entrar(page, 'gabinete.a@qa03.test');
    const sin = await importar(page, [csv()]);
    expect(sin.status()).toBe(409);
    expect(await sin.text()).toContain('DETECTOR_REQUERIDO');
    const nueva = await importar(page, await blackline('BL-HTTP'));
    expect(nueva.status()).toBe(409);
    expect(await nueva.text()).toContain('DETECTOR_NO_REGISTRADO');
    const mala = await page.request.post(`${API}/importar-lote`, { multipart: formulario([csv()], { detectores: '{no' }) });
    expect(mala.status()).toBe(400);
  });
});

test.describe('CP-085 · el rol de la HU registra con los permisos que tiene', () => {
  test('gabinete da de alta desde la importación y queda en la auditoría', async ({ page }) => {
    await entrar(page, 'gabinete.a@qa03.test');
    expect((await importar(page, [csv()], [{ clave: 'archivo:0', numeroSerie: 'CW-GAB', registrar: true }])).status()).toBe(201);
    const [fila] = await sql`SELECT u.email FROM auditoria_acciones a JOIN usuarios u ON u.id = a.usuario_id
      WHERE a.registro_id = ${await idEquipo('CW-GAB')} AND a.accion = 'equipo.crear_importacion'`;
    expect(fila?.email).toBe('gabinete.a@qa03.test');
  });
});

test.describe('CP-086 · DEF-13 de punta a punta: detector registrado en HU-22', () => {
  test('Blackline del catálogo se importa sin pedir datos', async ({ page }) => {
    await entrar(page, 'gabinete.a@qa03.test');
    const d = await abrirModal(page, 'Blackline', await blackline('H22-BL'));
    await enviar(d).click();
    await page.waitForTimeout(4000);
    await foto(page, 'EV-CP-086_blackline-catalogo-importa');
    await importado(d);
  });
  test('Crowcon del catálogo aparece para elegirlo', async ({ page }) => {
    await entrar(page, 'gabinete.a@qa03.test');
    const d = await abrirModal(page, 'Crowcon', [csv()]);
    await enviar(d).click();
    await expect(d.getByRole('combobox')).toBeVisible({ timeout: 20_000 });
    await foto(page, 'EV-CP-086_crowcon-catalogo-aparece');
    await expect(d.getByRole('combobox').getByRole('option', { name: /H22-CW/ })).toHaveCount(1, { timeout: 3000 });
  });
});
