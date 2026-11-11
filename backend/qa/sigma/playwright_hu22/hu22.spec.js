// SIG-816 · HU-22: API por HTTP real y pantalla, con la sesión real del login.
// Los datos salen de sembrar.cjs; la clave de prueba, de QA_HU22_CLAVE.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const ExcelJS = createRequire(path.join(backend, 'package.json'))('exceljs');

const CLAVE = process.env.QA_HU22_CLAVE;
// `nest --watch` reinicia el API si algo se escribe bajo backend/: las salidas van fuera y se copian al final.
const SALIDA = process.env.QA_HU22_SALIDA;
const API = '/api/monitoreo/analisis-datos';
const CATALOGO = '/espacios/QA22A/analisis-datos/detectores';
const serieDe = (equipo) => `/espacios/QA22A/analisis-datos?equipo=${equipo}&gas=H2S&desde=2026-10-01T00:00:00&hasta=2026-10-01T23:59:59`;
const dia = (d) => new Date(Date.now() - 5 * 3_600_000 + d * 86_400_000).toISOString().slice(0, 10);
const cuerpo = (cambios = {}) => ({ serie: 'QA-API-1', marca: 'Blackline', modelo: 'G7c', fechaCalibracion: dia(-30), fechaVencimiento: dia(300), ...cambios });

async function entrar(page, email, destino = '/') {
  await page.goto('/login');
  await page.getByPlaceholder('usuario@sigma.pe').fill(email);
  await page.locator('input[type="password"]').fill(CLAVE);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 });
  if (destino !== '/') await page.goto(destino);
}

/** Device Report de Blackline: el único export real que trae la fila `Gas bump`. */
async function deviceReport(filas) {
  const wb = new ExcelJS.Workbook();
  const hoja = wb.addWorksheet('datos');
  hoja.addRow(['User_DateTime', 'Event_Type', 'Unit_ID', 'Sensor_1_Gas', 'Sensor_1_Reading', 'Sensor_1_Unit']);
  for (const f of filas) hoja.addRow(f);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
const adjunto = (nombre, buffer) => ({ name: nombre, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer });
const detectorDe = async (page, serie) => (await (await page.request.get(`${API}/detectores`)).json()).find((d) => d.serie === serie);

test.describe('CP-055 · permisos por HTTP real', () => {
  test('sin sesión responde 401 al consultar, crear y editar', async ({ request }) => {
    expect((await request.get(`${API}/detectores`)).status()).toBe(401);
    expect((await request.post(`${API}/detectores`, { data: cuerpo() })).status()).toBe(401);
    expect((await request.put(`${API}/detectores/00000000-0000-4000-8000-000000000000`, { data: cuerpo() })).status()).toBe(401);
  });

  test('con solo equipos:ver consulta, pero crear y editar responden 403', async ({ page }) => {
    await entrar(page, 'lider.a@qa22.test');
    const lista = await page.request.get(`${API}/detectores`);
    expect(lista.status()).toBe(200);
    const [d] = await lista.json();
    expect((await page.request.post(`${API}/detectores`, { data: cuerpo({ serie: 'QA-LIDER' }) })).status()).toBe(403);
    expect((await page.request.put(`${API}/detectores/${d.id}`, { data: cuerpo({ serie: d.serie }) })).status()).toBe(403);
  });

  test('un rol sin permisos de equipos recibe 403 al consultar', async ({ page }) => {
    await entrar(page, 'firma.a@qa22.test');
    expect((await page.request.get(`${API}/detectores`)).status()).toBe(403);
  });

  test('un espacio sin el módulo responde 403', async ({ page }) => {
    await entrar(page, 'admin.b@qa22.test');
    expect((await page.request.get(`${API}/detectores`)).status()).toBe(403);
  });

  test('un rol con el módulo oculto responde 403', async ({ page }) => {
    await entrar(page, 'admin.c@qa22.test');
    expect((await page.request.get(`${API}/detectores`)).status()).toBe(403);
  });
});

test.describe('CP-056 · errores de la API: nunca 500', () => {
  test('entradas inválidas responden 400, el duplicado 409 y otro programa 404', async ({ page }) => {
    await entrar(page, 'admin.a@qa22.test');
    for (const data of [{}, cuerpo({ serie: null }), cuerpo({ marca: 5 }), cuerpo({ ultimoBump: 123 }), cuerpo({ serie: 'S'.repeat(61) }), cuerpo({ fechaVencimiento: 'x' })]) {
      expect((await page.request.post(`${API}/detectores`, { data })).status(), JSON.stringify(data).slice(0, 80)).toBe(400);
    }
    const r = await page.request.post(`${API}/detectores`, { data: cuerpo({ serie: 'QA-API-DUP' }) });
    expect(r.status()).toBe(201);
    const creado = await r.json();
    expect(creado.estado).toBe('vigente');
    expect((await page.request.post(`${API}/detectores`, { data: cuerpo({ serie: ' qa-api-dup ' }) })).status()).toBe(409);
    expect((await page.request.put(`${API}/detectores/no-es-uuid`, { data: cuerpo() })).status()).toBe(400);
    expect((await page.request.put(`${API}/detectores/00000000-0000-4000-8000-000000000000`, { data: cuerpo() })).status()).toBe(404);
    expect((await page.request.put(`${API}/detectores/${creado.id}`, { data: cuerpo({ serie: 'OTRA' }) })).status()).toBe(400);
  });
});

test.describe('CP-057 · CA-01: registrar desde la pantalla', () => {
  for (const [nombre, serie, vence, etiqueta] of [
    ['vigente', 'QA-UI-VIG', 200, 'Vigente'], ['por vencer', 'QA-UI-POR', 30, 'Por vencer'], ['vencido', 'QA-UI-VEN', -1, 'Vencido'],
  ]) {
    test(`el detector ${nombre} aparece con su estado y sigue al recargar`, async ({ page }) => {
      await entrar(page, 'admin.a@qa22.test', CATALOGO);
      await page.getByRole('button', { name: 'Registrar detector' }).click();
      const form = page.locator('form');
      await form.locator('[name=serie]').fill(serie);
      await form.locator('[name=marca]').fill('Blackline');
      await form.locator('[name=modelo]').fill('G7c');
      await form.locator('[name=fechaCalibracion]').fill(dia(-60));
      await form.locator('[name=fechaVencimiento]').fill(dia(vence));
      await form.getByRole('button', { name: 'Guardar detector' }).click();
      await expect(page.getByRole('status')).toHaveText('Detector guardado.');
      const fila = page.getByRole('row', { name: new RegExp(serie) });
      await expect(fila).toContainText(etiqueta);
      await page.reload();
      await expect(page.getByRole('row', { name: new RegExp(serie) })).toContainText(etiqueta);
      if (nombre === 'por vencer') await page.screenshot({ path: `${SALIDA}/EV-CP-057_catalogo-con-estados.png`, fullPage: true });
    });
  }
});

test.describe('CP-058 · errores y consulta en pantalla', () => {
  test('el duplicado muestra el motivo y no agrega filas', async ({ page }) => {
    await entrar(page, 'admin.a@qa22.test', CATALOGO);
    await expect(page.getByRole('row', { name: /QA-VIGENTE/ })).toBeVisible();
    const filas = await page.getByRole('row').count();
    await page.getByRole('button', { name: 'Registrar detector' }).click();
    const form = page.locator('form');
    await form.locator('[name=serie]').fill('qa-vigente');
    await form.locator('[name=marca]').fill('Blackline');
    await form.locator('[name=modelo]').fill('G7c');
    await form.locator('[name=fechaCalibracion]').fill(dia(-60));
    await form.locator('[name=fechaVencimiento]').fill(dia(100));
    await form.getByRole('button', { name: 'Guardar detector' }).click();
    await expect(page.getByText('Ya existe un detector con esa serie en este programa.')).toBeVisible();
    await page.screenshot({ path: `${SALIDA}/EV-CP-058_duplicado.png`, fullPage: true });
    await form.getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.getByRole('row')).toHaveCount(filas);
  });

  test('sin campos obligatorios el navegador no envía el formulario', async ({ page }) => {
    await entrar(page, 'admin.a@qa22.test', CATALOGO);
    await page.getByRole('button', { name: 'Registrar detector' }).click();
    let enviados = 0;
    page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/detectores')) enviados++; });
    await page.locator('form').getByRole('button', { name: 'Guardar detector' }).click();
    expect(await page.locator('form [name=serie]').evaluate((e) => e.validity.valueMissing)).toBe(true);
    expect(enviados).toBe(0);
  });

  test('al editar, la serie es de solo lectura y los datos se actualizan', async ({ page }) => {
    await entrar(page, 'admin.a@qa22.test', CATALOGO);
    await page.getByRole('button', { name: 'Editar detector QA-SINCERT', exact: true }).click();
    const form = page.locator('form');
    await expect(form.locator('[name=serie]')).toHaveAttribute('readonly', '');
    await form.locator('[name=marca]').fill('Blackline');
    await form.locator('[name=modelo]').fill('G7');
    await form.locator('[name=fechaCalibracion]').fill(dia(-10));
    await form.locator('[name=fechaVencimiento]').fill(dia(355));
    await form.getByRole('button', { name: 'Guardar detector' }).click();
    const fila = page.getByRole('row', { name: /^QA-SINCERT / });
    await expect(fila).toContainText('Vigente');
    await expect(fila).not.toContainText('Datos por completar');
  });

  test('la búsqueda filtra por serie, marca y modelo y avisa si no hay coincidencias', async ({ page }) => {
    await entrar(page, 'admin.a@qa22.test', CATALOGO);
    const buscar = page.getByLabel('Buscar serie, marca o modelo');
    await buscar.fill('qa-vencido');
    await expect(page.getByRole('row', { name: /QA-VENCIDO/ })).toBeVisible();
    await expect(page.getByRole('row', { name: /QA-VIGENTE/ })).toHaveCount(0);
    await buscar.fill('no-existe-zz');
    await expect(page.getByText('No hay detectores que coincidan con la búsqueda.')).toBeVisible();
  });

  test('con solo equipos:ver se ve el catálogo sin Registrar ni Editar', async ({ page }) => {
    await entrar(page, 'lider.a@qa22.test', CATALOGO);
    await expect(page.getByRole('row', { name: /QA-VENCIDO/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Registrar detector' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Editar detector/ })).toHaveCount(0);
    await page.screenshot({ path: `${SALIDA}/EV-CP-058_solo-consulta.png`, fullPage: true });
  });
});

test.describe('CP-059 · CA-03: el aviso en la serie', () => {
  test('calibración vencida: aviso con fecha y acceso al catálogo', async ({ page }) => {
    await entrar(page, 'lider.a@qa22.test', serieDe('QA-VENCIDO'));
    const zona = page.getByRole('region', { name: 'Estado del detector' });
    await expect(zona).toContainText('Detector QA-VENCIDO');
    const aviso = zona.getByRole('alert');
    await expect(aviso).toContainText(`Calibración vencida desde ${dia(-30)}.`);
    await page.screenshot({ path: `${SALIDA}/EV-CP-059_aviso-vencida.png`, fullPage: false });
    await aviso.getByRole('link', { name: 'Revisar catálogo' }).click();
    await page.waitForURL(/analisis-datos\/detectores/);
    await expect(page.getByRole('heading', { name: 'Catálogo de detectores' })).toBeVisible();
  });


  test('sin vigencia registrada: aviso propio, no se presume apto', async ({ page }) => {
    await entrar(page, 'lider.a@qa22.test', serieDe('QA-SINCERT2'));
    await expect(page.getByRole('region', { name: 'Estado del detector' }).getByRole('alert'))
      .toContainText('El detector no tiene una vigencia de calibración registrada.');
  });

  for (const serie of ['QA-VIGENTE', 'QA-PORVENCER']) {
    test(`${serie}: muestra la identidad, sin aviso de calibración vencida`, async ({ page }) => {
      await entrar(page, 'lider.a@qa22.test', serieDe(serie));
      const zona = page.getByRole('region', { name: 'Estado del detector' });
      await expect(zona).toContainText(`Detector ${serie}`);
      await expect(zona.getByRole('alert')).toHaveCount(0);
    });
  }
});

/** Los tres exports obligatorios de Blackline; el Device Report trae las filas de evento. */
async function lote(serie, eventos) {
  const instante = `${dia(-2)} 06:00:00`;
  const libro = async (encabezado, filas) => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Export');
    ws.addRow(encabezado);
    for (const f of filas) ws.addRow(f);
    return Buffer.from(await wb.xlsx.writeBuffer());
  };
  return [
    adjunto('STEL.xlsx', await libro(['Date/Time', 'Device ID', 'Sensor Type', 'Sensor Reading', 'Sensor Units'], [[instante, serie, 'H2S', 1, 'ppm']])),
    adjunto('DeviceLog.xlsx', await libro(['Date/Time', 'Device ID', 'Sensor 1 Type', 'Sensor 1 Reading', 'Sensor 1 Unit'], [[instante, serie, 'H2S', 1, 'ppm']])),
    adjunto(`DATA ${serie}.xlsx`, await libro(['User_DateTime', 'Event_Type', 'Unit_ID', 'Sensor_1_Gas', 'Sensor_1_Reading', 'Sensor_1_Unit'],
      [[instante, 'Location', serie, 'H2S', 1, 'ppm'], ...eventos.map(([t, e]) => [t, e, serie, 'H2S', 0, 'ppm'])])),
  ];
}
function formulario(archivos, extra = {}) {
  const f = new FormData();
  for (const a of archivos) f.append('archivos', new File([a.buffer], a.name, { type: a.mimeType }));
  f.append('confirmarCadencia', 'true');
  for (const [k, v] of Object.entries(extra)) f.append(k, v);
  return f;
}
const importarLote = (page, archivos, extra) => page.request.post(`${API}/importar-lote`, { multipart: formulario(archivos, extra) });

test.describe('CP-060 · CA-02: importar el lote real por HTTP', () => {
  test('el Gas bump del Device Report actualiza el catálogo', async ({ page }) => {
    await entrar(page, 'admin.a@qa22.test');
    expect((await page.request.post(`${API}/detectores`, { data: cuerpo({ serie: 'QA-VIGENTE-2' }) })).status()).toBe(201);
    const r = await importarLote(page, await lote('QA-VIGENTE-2', [[`${dia(-2)} 06:30:15`, 'Gas bump']]),
      { detectores: JSON.stringify([{ clave: 'blackline:QA-VIGENTE-2', registrar: true }]) });
    expect(r.status(), await r.text()).toBe(201);
    expect(await detectorDe(page, 'QA-VIGENTE-2')).toMatchObject({ ultimoBump: `${dia(-2)}T06:30:15`, marca: 'Blackline', modelo: 'G7c', estado: 'vigente' });
  });

  test('un lote incompleto no se importa ni toca el último bump', async ({ page }) => {
    await entrar(page, 'admin.a@qa22.test');
    const antes = (await detectorDe(page, 'QA-VENCIDO')).ultimoBump;
    const [, , report] = await lote('QA-VENCIDO', [[`${dia(-1)} 06:30:15`, 'Gas bump']]);
    expect((await importarLote(page, [report])).status()).toBe(400);
    expect((await detectorDe(page, 'QA-VENCIDO')).ultimoBump).toBe(antes);
  });

  test('un archivo de otro formato se rechaza con 400', async ({ page }) => {
    await entrar(page, 'admin.a@qa22.test');
    const r = await page.request.post(`${API}/importar-lote`, { multipart: { archivos: { name: 'mal.txt', mimeType: 'text/plain', buffer: Buffer.from('x') } } });
    expect(r.status()).toBe(400);
  });
});

test.describe('CP-061 · flujo: detector desconocido en el archivo', () => {
  test('pide confirmar el alta, queda por completar y se ve en el catálogo', async ({ page }) => {
    await entrar(page, 'admin.a@qa22.test');
    const archivos = await lote('QA-NUEVO-1', [[`${dia(-3)} 07:00:00`, 'Gas bump']]);
    const sin = await importarLote(page, archivos);
    expect(sin.status(), await sin.text()).toBe(409);
    expect(await sin.text()).toContain('DETECTOR_NO_REGISTRADO');
    expect(await detectorDe(page, 'QA-NUEVO-1')).toBeUndefined();
    const con = await importarLote(page, archivos, { detectores: JSON.stringify([{ clave: 'blackline:QA-NUEVO-1', registrar: true }]) });
    expect(con.status(), await con.text()).toBe(201);
    expect(await detectorDe(page, 'QA-NUEVO-1')).toMatchObject({ estado: 'sin_certificado', pendienteCompletar: true, ultimoBump: `${dia(-3)}T07:00:00` });
    await page.goto(CATALOGO);
    await expect(page.getByRole('row', { name: /QA-NUEVO-1/ })).toContainText('Datos por completar');
  });
});

test.describe('CP-062 · flujo: registrar en el catálogo y luego importar esa serie', () => {
  test('la revisión previa reconoce al detector ya registrado', async ({ page }) => {
    test.fail(true, 'DEF-13 abierto: la importación consulta equipos, no gas_detectores');
    await entrar(page, 'admin.a@qa22.test');
    expect((await page.request.post(`${API}/detectores`, { data: cuerpo({ serie: 'QA-CAT-1' }) })).status()).toBe(201);
    const f = formulario(await lote('QA-CAT-1', [[`${dia(-2)} 07:00:00`, 'Gas bump']]));
    const r = await page.request.post(`${API}/revisar-detectores`, { multipart: f });
    expect(r.status(), await r.text()).toBe(200);
    expect((await r.json()).pendientes).toEqual([]);
  });

  test('importar sin confirmar nada actualiza su último bump', async ({ page }) => {
    test.fail(true, 'DEF-13 abierto: la importación consulta equipos, no gas_detectores');
    await entrar(page, 'admin.a@qa22.test');
    await page.request.post(`${API}/detectores`, { data: cuerpo({ serie: 'QA-CAT-2' }) });
    const r = await importarLote(page, await lote('QA-CAT-2', [[`${dia(-2)} 07:00:00`, 'Gas bump']]));
    expect(r.status(), await r.text()).toBe(201);
    expect((await detectorDe(page, 'QA-CAT-2')).ultimoBump).toBe(`${dia(-2)}T07:00:00`);
  });

  test('en pantalla, el modal no pide registrar otra vez un detector del catálogo', async ({ page }) => {
    test.fail(true, 'DEF-13 abierto: la importación consulta equipos, no gas_detectores');
    await entrar(page, 'admin.a@qa22.test');
    await page.request.post(`${API}/detectores`, { data: cuerpo({ serie: 'QA-CAT-3' }) });
    await page.goto(serieDe('QA-VIGENTE'));
    await page.getByRole('button', { name: 'Subir archivos' }).click();
    const dialogo = page.getByRole('dialog');
    await dialogo.getByRole('radio', { name: /Blackline/ }).click();
    await dialogo.locator('input[type=file]').setInputFiles(await lote('QA-CAT-3', [[`${dia(-2)} 07:00:00`, 'Gas bump']]));
    await dialogo.getByRole('button', { name: 'Enviar' }).click();
    await page.waitForTimeout(5000);
    await page.screenshot({ path: `${SALIDA}/EV-CP-062_modal-importar.png`, fullPage: false });
    await expect(page.getByText('Registrar el detector Blackline')).toHaveCount(0);
  });
});

test.describe('CP-063 · permisos del responsable sin revisión de fichas', () => {
  test('con equipos:ver y sin campo.fichas_revisar, importar responde 403', async ({ page }) => {
    await entrar(page, 'monitor.a@qa22.test');
    expect((await page.request.get(`${API}/detectores`)).status()).toBe(200);
    expect((await importarLote(page, await lote('QA-VENCIDO', [[`${dia(-1)} 06:30:15`, 'Gas bump']]))).status()).toBe(403);
  });

  test('con equipos:ver y sin campo.fichas_revisar, la pantalla del catálogo abre', async ({ page }) => {
    await entrar(page, 'monitor.a@qa22.test', CATALOGO);
    await expect(page.getByRole('row', { name: /QA-VENCIDO/ })).toBeVisible({ timeout: 20_000 });
  });
});

test.describe('CP-065 · CA-02: un archivo que solo trae eventos', () => {
  // Criterio literal: «importo UN archivo con eventos». Es lo que el documento de la HU admite.
  test('un archivo solo con eventos de bump, sin lecturas, actualiza el catálogo', async ({ page }) => {
    test.fail(true, 'DEF-14 abierto: el lote exige los tres exports aunque el archivo solo traiga eventos');
    await entrar(page, 'admin.a@qa22.test');
    await page.request.post(`${API}/detectores`, { data: cuerpo({ serie: 'QA-SOLO-EV' }) });
    const archivo = await deviceReport([[`${dia(-2)} 06:30:15`, 'Gas bump', 'QA-SOLO-EV', '', '', '']]);
    const r = await page.request.post(`${API}/importar-lote`, { multipart: { archivos: adjunto('DATA QA-SOLO-EV.xlsx', archivo) } });
    expect(r.status(), await r.text()).toBe(201);
    expect((await detectorDe(page, 'QA-SOLO-EV')).ultimoBump).toBe(`${dia(-2)}T06:30:15`);
  });

  test('el endpoint de un solo archivo tampoco acepta el archivo solo con eventos', async ({ page }) => {
    test.fail(true, 'DEF-14 abierto: la rama de eventos sin lecturas no se alcanza por ningún endpoint');
    await entrar(page, 'admin.a@qa22.test');
    await page.request.post(`${API}/detectores`, { data: cuerpo({ serie: 'QA-EV-IND' }) });
    const archivo = await deviceReport([[`${dia(-2)} 06:30:15`, 'Gas bump', 'QA-EV-IND', '', '', '']]);
    const r = await page.request.post(`${API}/importar`, { multipart: { archivo: adjunto('DATA QA-EV-IND.xlsx', archivo) } });
    expect(r.status(), await r.text()).toBe(201);
    expect((await detectorDe(page, 'QA-EV-IND')).ultimoBump).toBe(`${dia(-2)}T06:30:15`);
  });
});
