// SS-23 · HU-22 «Ver vista de flota con solo excepciones» — pantalla y API por
// HTTP real, con la sesión real del login. Datos: sembrar.cjs. Clave: QA_SS23_CLAVE.
import { test, expect } from '@playwright/test';

const CLAVE = process.env.QA_SS23_CLAVE;
const SALIDA = process.env.QA_SS23_SALIDA;
const API = '/api/monitoreo/analisis-datos/flota';
const RANGO = 'desde=2026-10-01&hasta=2026-10-01';
const FLOTA = (extra = '', rango = RANGO) =>
  `/espacios/SS23A/analisis-datos/flota?${rango}${extra}`;
const USUARIO = 'lider.ss23@qa.test';

async function entrar(page, destino, usuario = USUARIO) {
  await page.goto(`/login?next=${encodeURIComponent(destino)}`);
  await page.getByPlaceholder('usuario@sigma.pe').fill(usuario);
  await page.locator('input[type="password"]').fill(CLAVE);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 });
  if (destino !== '/') await page.goto(destino);
}

const casilla = (page) => page.getByRole('checkbox', { name: 'Solo excepciones' });
const filaDe = (page, equipo) =>
  page.locator('tbody tr').filter({ has: page.locator('th').getByText(equipo, { exact: false }) });

test.describe('CP-578 · CA-03: cada fila muestra el motivo de su excepción', () => {
  test('la flota filtrada nombra el motivo y su detalle', async ({ page }) => {
    await entrar(page, FLOTA());
    await expect(page.getByRole('heading', { name: 'Vista de flota' })).toBeVisible();
    await expect(page.locator('tbody tr')).toHaveCount(6);

    await expect(filaDe(page, 'SS23-ALARMA')).toContainText('Alarmas');
    await expect(filaDe(page, 'SS23-ALARMA')).toContainText('episodio(s) en el periodo');
    await expect(filaDe(page, 'SS23-SINREG')).toContainText('Sin registro de seguridad');
    await expect(filaDe(page, 'SS23-SINREG')).toContainText('día(s) con mediciones sin registro');
    await expect(filaDe(page, 'SS23-VENCIDO')).toContainText('Calibración vencida');
    await expect(filaDe(page, 'SS23-VENCIDO')).toContainText('Venció 2026-09-01');
    await expect(filaDe(page, 'SS23-SINCERT')).toContainText('Sin certificado');
    await expect(filaDe(page, 'SS23-SINCERT')).toContainText(
      'Registra o completa el certificado de calibración',
    );
    await page.screenshot({ path: `${SALIDA}/EV-CP-578_motivos-por-detector.png`, fullPage: true });
  });

  test('los detectores conformes no aparecen con el filtro puesto', async ({ page }) => {
    await entrar(page, FLOTA());
    for (const conforme of ['SS23-LIMPIO', 'SS23-PORVENCER'])
      await expect(page.getByRole('link', { name: conforme, exact: true })).toHaveCount(0);
  });

  test('la cabecera resume cuántos de cuántos y el periodo', async ({ page }) => {
    await entrar(page, FLOTA());
    await expect(page.getByRole('status')).toHaveText(
      '6 de 8 detectores · 6 con excepciones · 2026-10-01 a 2026-10-01',
    );
  });
});

test.describe('CP-579 · CA-03: un detector con varias condiciones muestra todos sus motivos', () => {
  test('SS23-MULTI lleva alarmas, fuera de límite, sin registro y calibración vencida', async ({ page }) => {
    await entrar(page, FLOTA());
    const fila = filaDe(page, 'SS23-MULTI');
    for (const motivo of ['Alarmas', 'Fuera de límite', 'Sin registro de seguridad', 'Calibración vencida'])
      await expect(fila).toContainText(motivo);
    await expect(fila).not.toContainText('Sin excepciones');
    await fila.screenshot({ path: `${SALIDA}/EV-CP-579_varios-motivos.png` });
  });
});

test.describe('CP-580 · CA-02: la casilla «Solo excepciones»', () => {
  test('la vista abre con el filtro activado', async ({ page }) => {
    await entrar(page, FLOTA());
    await expect(casilla(page)).toBeChecked();
  });

  test('al desactivarla aparece toda la flota y la URL lo refleja', async ({ page }) => {
    await entrar(page, FLOTA());
    await casilla(page).click();
    await page.waitForURL(/soloExcepciones=false/);
    await expect(casilla(page)).not.toBeChecked();
    await expect(page.locator('tbody tr')).toHaveCount(8);
    await expect(filaDe(page, 'SS23-LIMPIO')).toContainText('Sin excepciones');
    await expect(filaDe(page, 'SS23-PORVENCER')).toContainText('Por vencer');
    await expect(page.getByRole('status')).toHaveText(
      '8 de 8 detectores · 6 con excepciones · 2026-10-01 a 2026-10-01',
    );
    await page.screenshot({ path: `${SALIDA}/EV-CP-580_flota-completa.png`, fullPage: true });
  });

  test('volver a activarla recorta la lista sin cambiar los contadores', async ({ page }) => {
    await entrar(page, FLOTA('&soloExcepciones=false'));
    await casilla(page).click();
    await page.waitForURL(/soloExcepciones=true/);
    await expect(casilla(page)).toBeChecked();
    await expect(page.locator('tbody tr')).toHaveCount(6);
    await expect(page.getByRole('status')).toContainText('6 con excepciones');
  });
});

test.describe('CP-581 · CA-03: del detector a su serie', () => {
  test('el enlace conserva espacio, detector, gas y rango completo', async ({ page }) => {
    await entrar(page, FLOTA());
    await page.getByRole('link', { name: 'SS23-ALARMA', exact: true }).click();
    await page.waitForURL(/\/espacios\/SS23A\/analisis-datos\?/);
    expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({
      equipo: 'SS23-ALARMA',
      gas: 'H2S',
      desde: '2026-10-01T00:00:00',
      hasta: '2026-10-01T23:59:59',
    });
    await page.screenshot({ path: `${SALIDA}/EV-CP-581_serie-con-filtros.png`, fullPage: true });
  });

  test('«Volver al análisis» sale del módulo sin perder el espacio', async ({ page }) => {
    await entrar(page, FLOTA());
    await page.getByRole('link', { name: 'Volver al análisis' }).click();
    await page.waitForURL(/\/espacios\/SS23A\/analisis-datos$/);
  });
});

test.describe('CP-576 y CP-577 · CA-02: los dos estados vacíos se distinguen', () => {
  test('un periodo conforme dice que ningún detector requiere atención', async ({ page }) => {
    await entrar(page, FLOTA('', 'desde=2026-06-05&hasta=2026-06-05'));
    await expect(
      page.getByText('Ningún detector requiere atención', { exact: false }),
    ).toBeVisible();
    await expect(page.getByRole('status')).toContainText('0 de 1 detectores');
    await page.screenshot({ path: `${SALIDA}/EV-CP-577_flota-conforme.png`, fullPage: true });
  });

  test('un periodo sin lecturas dice que no hay mediciones válidas', async ({ page }) => {
    await entrar(page, FLOTA('', 'desde=2026-06-01&hasta=2026-06-01'));
    await expect(
      page.getByText('No hay mediciones válidas en este periodo', { exact: false }),
    ).toBeVisible();
    await page.screenshot({ path: `${SALIDA}/EV-CP-576_sin-mediciones.png`, fullPage: true });
  });
});

test.describe('CP-586 · CA-02: detector parado con la calibración vencida', () => {
  test('SS23-PARADO sale como excepción en las dos vistas, con su motivo y sin enlace', async ({ page }) => {
    await entrar(page, FLOTA());
    const parado = filaDe(page, 'SS23-PARADO');
    await expect(parado).toHaveCount(1);
    for (const t of ['Sin lecturas', 'Calibración vencida', 'Venció 2026-07-01'])
      await expect(parado).toContainText(t);
    await expect(parado.getByRole('link')).toHaveCount(0);
    await page.screenshot({ path: `${SALIDA}/EV-CP-586_parado-filtrada.png`, fullPage: true });
    await casilla(page).click();
    await page.waitForURL(/soloExcepciones=false/);
    await expect(page.locator('tbody tr')).toHaveCount(8);
    await expect(filaDe(page, 'SS23-PARADO')).toContainText('Calibración vencida');
    await page.screenshot({ path: `${SALIDA}/EV-CP-586_parado-completa.png`, fullPage: true });
  });

  test('un periodo sin ninguna lectura muestra los detectores vencidos', async ({ page }) => {
    await entrar(page, FLOTA('', 'desde=2026-11-01&hasta=2026-11-01'));
    await expect(page.locator('tbody tr')).toHaveCount(4);
    for (const d of ['SS23-MULTI', 'SS23-PARADO', 'SS23-PORVENCER', 'SS23-VENCIDO'])
      await expect(filaDe(page, d)).toContainText('Sin lecturas');
  });

  test('el mismo detector sí está registrado en el módulo, con el certificado vencido', async ({ page }) => {
    await entrar(page, '/');
    const r = await page.request.get('/api/monitoreo/analisis-datos/detectores');
    expect(r.status()).toBe(200);
    const parado = (await r.json()).find((d) => (d.serie ?? d.numeroSerie) === 'SS23-PARADO');
    expect(parado, 'SS23-PARADO debe estar en el registro de detectores').toBeTruthy();
    expect(parado.fechaVencimiento ?? parado.fecha_vencimiento).toBe('2026-07-01');
  });

  test('la pantalla de registro de detectores sí lo muestra', async ({ page }) => {
    await entrar(page, '/espacios/SS23A/analisis-datos/detectores');
    await expect(page.getByText('SS23-PARADO', { exact: false }).first()).toBeVisible({
      timeout: 30_000,
    });
    await page.screenshot({ path: `${SALIDA}/EV-DEF-75_parado-en-registro.png`, fullPage: true });
  });
});

test.describe('CP-584 · usabilidad y accesibilidad de la vista', () => {
  test('U9: la tabla se recorre con el teclado y el foco se ve', async ({ page }) => {
    await entrar(page, FLOTA());
    await casilla(page).focus();
    await expect(casilla(page)).toBeFocused();
    await page.keyboard.press('Space');
    await page.waitForURL(/soloExcepciones=false/);
    const primero = page.getByRole('link', { name: 'SS23-ALARMA', exact: true });
    await primero.focus();
    await expect(primero).toBeFocused();
  });

  test('U10: la tabla tiene título accesible y encabezados de columna', async ({ page }) => {
    await entrar(page, FLOTA());
    await expect(page.locator('table caption')).toHaveText(
      'Flota de detectores del 2026-10-01 al 2026-10-01',
    );
    await expect(page.locator('thead th')).toHaveText([
      'Detector',
      'Alarmas',
      'Horas fuera de límite',
      'Jornadas sin registrar',
      'Calibración',
      'Motivos de atención',
    ]);
  });

  test('U4: la ayuda desplegable explica qué cuenta como excepción', async ({ page }) => {
    await entrar(page, FLOTA());
    await page.getByText('¿Qué detectores aparecen como excepción?').click();
    await expect(
      page.getByText('Una calibración solo «Por vencer» no activa este filtro', { exact: false }),
    ).toBeVisible();
    await page.screenshot({ path: `${SALIDA}/EV-CP-584_ayuda-excepciones.png`, fullPage: true });
  });

  test('U7: a 375 px la tabla sigue siendo utilizable', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await entrar(page, FLOTA());
    await expect(page.getByRole('heading', { name: 'Vista de flota' })).toBeVisible();
    await expect(casilla(page)).toBeVisible();
    await expect(page.locator('tbody tr')).toHaveCount(6);
    await page.screenshot({ path: `${SALIDA}/EV-CP-584_movil-375.png`, fullPage: true });
  });

  test('U8: la casilla responde al instante y muestra que está cargando', async ({ page }) => {
    await entrar(page, FLOTA());
    await expect(page.locator('tbody tr')).toHaveCount(6);
    await page.route('**/analisis-datos/flota?**soloExcepciones=false**', async (r) => {
      await new Promise((ok) => setTimeout(ok, 1500));
      await r.continue();
    });
    await casilla(page).click();
    expect(await casilla(page).isChecked()).toBe(false);
    await expect(page.locator('tbody tr')).toHaveCount(8);
  });

  test('U5: la casilla no aplica las fechas editadas sin consultar', async ({ page }) => {
    await entrar(page, FLOTA());
    await page.locator('input[type="date"]').first().fill('2026-10-05');
    await page.locator('input[type="date"]').nth(1).fill('2026-10-05');
    await casilla(page).click();
    await page.waitForURL(/soloExcepciones=false/);
    const q = new URL(page.url()).searchParams;
    expect([q.get('desde'), q.get('hasta')]).toEqual(['2026-10-01', '2026-10-01']);
    await expect(page.locator('input[type="date"]').first()).toHaveValue('2026-10-05');
  });

  test('U6: el campo «Hasta» limita el rango a 31 días', async ({ page }) => {
    await entrar(page, FLOTA());
    await page.locator('input[type="date"]').first().fill('2026-10-01');
    const hasta = page.locator('input[type="date"]').nth(1);
    await expect(hasta).toHaveAttribute('max', '2026-10-31');
    await hasta.fill('2026-11-01');
    await page.getByRole('button', { name: 'Consultar flota' }).click();
    expect(await hasta.evaluate((e) => e.validity.rangeOverflow)).toBe(true);
    expect(new URL(page.url()).searchParams.get('hasta')).toBe('2026-10-01');
  });
});

test.describe('CP-633 y CP-634 · CA-02: qué equipos forman la flota', () => {
  test('CP-633: un sonómetro del inventario no aparece como detector', async ({ page }) => {
    await entrar(page, `/espacios/SS23B/analisis-datos/flota?${RANGO}&soloExcepciones=false`, 'lider.ss23b@qa.test');
    await expect(filaDe(page, 'B-DETECTOR')).toHaveCount(1);
    await page.screenshot({ path: `${SALIDA}/EV-CP-633_equipos-ajenos-en-flota.png`, fullPage: true });
    await expect(filaDe(page, 'B-SONOMETRO')).toHaveCount(0);
  });

  test('CP-634: un detector dado de baja no aparece en la flota', async ({ page }) => {
    await entrar(page, `/espacios/SS23B/analisis-datos/flota?${RANGO}&soloExcepciones=false`, 'lider.ss23b@qa.test');
    await expect(filaDe(page, 'B-DETECTOR')).toHaveCount(1);
    await expect(filaDe(page, 'B-BAJA')).toHaveCount(0);
  });
});

test.describe('CP-635 · CA-02: la casilla no se queda bloqueada', () => {
  test('varios clics seguidos terminan con casilla, URL y lista de acuerdo', async ({ page }) => {
    await entrar(page, FLOTA());
    for (const filas of [8, 6, 8]) {
      await casilla(page).click();
      await expect(page.locator('tbody tr')).toHaveCount(filas);
      await expect(casilla(page)).toBeEnabled();
    }
    await expect(page).toHaveURL(/soloExcepciones=false/);
  });

  test('tras un error del servidor avisa y la casilla se puede volver a usar', async ({ page }) => {
    await entrar(page, FLOTA());
    await expect(page.locator('tbody tr')).toHaveCount(6);
    await page.route('**/analisis-datos/flota?**soloExcepciones=false**', (r) =>
      r.request().resourceType() === 'document' ? r.continue() : r.fulfill({ status: 500, json: { message: 'QA' } }));
    await casilla(page).click();
    await expect(page.locator('tbody tr')).toHaveCount(0);
    await expect(casilla(page)).toBeEnabled();
    await page.screenshot({ path: `${SALIDA}/EV-CP-635_error-servidor.png`, fullPage: true });
    await casilla(page).click();
    await expect(page.locator('tbody tr')).toHaveCount(6);
  });

  test('ir a la serie y volver atrás conserva la vista y la casilla usable', async ({ page }) => {
    await entrar(page, FLOTA());
    await casilla(page).click();
    await page.waitForURL(/soloExcepciones=false/);
    await page.getByRole('link', { name: 'SS23-ALARMA', exact: true }).click();
    await page.waitForURL(/equipo=SS23-ALARMA/);
    await page.goBack();
    await expect(page.locator('tbody tr')).toHaveCount(8);
    await expect(casilla(page)).not.toBeChecked();
    await expect(casilla(page)).toBeEnabled();
  });
});

test.describe('CP-584 · enlace desde Inicio', () => {
  test('Inicio abre la flota completa y coincide con su total de detectores', async ({ page }) => {
    await entrar(page, '/espacios/SS23A/inicio');
    const enlace = page.getByRole('link', { name: 'Abrir análisis de gases' });
    await expect(enlace).toHaveAttribute('href', /flota\?.*soloExcepciones=false/, { timeout: 30_000 });
    await page.screenshot({ path: `${SALIDA}/EV-CP-584_inicio.png`, fullPage: true });
    await enlace.click();
    await page.waitForURL(/analisis-datos\/flota/);
    await expect(casilla(page)).not.toBeChecked();
    await expect(page.getByRole('status')).toContainText('8 de 8 detectores');
  });
});

test.describe('CP-574 y CP-575 · CA-02: el endpoint por HTTP real', () => {
  test('sin sesión responde 401', async ({ request }) => {
    expect((await request.get(`${API}?${RANGO}`)).status()).toBe(401);
  });

  test('valores aceptados del parámetro responden 200 y filtran', async ({ page }) => {
    await entrar(page, '/');
    for (const [valor, filas] of [
      ['true', 6],
      ['1', 6],
      ['false', 8],
      ['0', 8],
    ]) {
      const r = await page.request.get(`${API}?${RANGO}&soloExcepciones=${valor}`);
      expect(r.status(), valor).toBe(200);
      const cuerpo = await r.json();
      expect(cuerpo.equipos.length, valor).toBe(filas);
      expect(cuerpo.totalEquipos, valor).toBe(8);
      expect(cuerpo.equiposConExcepciones, valor).toBe(6);
    }
  });

  test('omitir el parámetro conserva el contrato previo', async ({ page }) => {
    await entrar(page, '/');
    const cuerpo = await (await page.request.get(`${API}?${RANGO}`)).json();
    expect(cuerpo.equipos.length).toBe(8);
  });

  test('entradas inválidas responden 400 y no 500', async ({ page }) => {
    await entrar(page, '/');
    for (const q of [
      `${RANGO}&soloExcepciones=si`,
      `${RANGO}&soloExcepciones=TRUE`,
      `${RANGO}&soloExcepciones=`,
      'desde=2026-02-30&hasta=2026-03-01',
      'desde=2026-10-02&hasta=2026-10-01',
      'desde=2026-10-01&hasta=2026-11-01',
      '',
    ])
      expect((await page.request.get(`${API}?${q}`)).status(), q).toBe(400);
  });

  test('cada equipo devuelto con el filtro trae al menos un motivo', async ({ page }) => {
    await entrar(page, '/');
    const cuerpo = await (await page.request.get(`${API}?${RANGO}&soloExcepciones=true`)).json();
    for (const d of cuerpo.equipos) expect(d.motivos.length).toBeGreaterThan(0);
  });
});
