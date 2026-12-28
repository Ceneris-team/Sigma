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

async function entrar(page, destino) {
  await page.goto(`/login?next=${encodeURIComponent(destino)}`);
  await page.getByPlaceholder('usuario@sigma.pe').fill(USUARIO);
  await page.locator('input[type="password"]').fill(CLAVE);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 });
  if (destino !== '/') await page.goto(destino);
}

const casilla = (page) => page.getByRole('checkbox', { name: 'Solo excepciones' });
const filaDe = (page, equipo) =>
  page.locator('tbody tr').filter({ has: page.getByRole('link', { name: equipo, exact: true }) });

test.describe('CP-578 · CA-03: cada fila muestra el motivo de su excepción', () => {
  test('la flota filtrada nombra el motivo y su detalle', async ({ page }) => {
    await entrar(page, FLOTA());
    await expect(page.getByRole('heading', { name: 'Vista de flota' })).toBeVisible();
    await expect(page.locator('tbody tr')).toHaveCount(5);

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
      '5 de 7 detectores · 5 con excepciones · 2026-10-01 a 2026-10-01',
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
    await expect(page.locator('tbody tr')).toHaveCount(7);
    await expect(filaDe(page, 'SS23-LIMPIO')).toContainText('Sin excepciones');
    await expect(filaDe(page, 'SS23-PORVENCER')).toContainText('Por vencer');
    await expect(page.getByRole('status')).toHaveText(
      '7 de 7 detectores · 5 con excepciones · 2026-10-01 a 2026-10-01',
    );
    await page.screenshot({ path: `${SALIDA}/EV-CP-580_flota-completa.png`, fullPage: true });
  });

  test('volver a activarla recorta la lista sin cambiar los contadores', async ({ page }) => {
    await entrar(page, FLOTA('&soloExcepciones=false'));
    await casilla(page).click();
    await page.waitForURL(/soloExcepciones=true/);
    await expect(casilla(page)).toBeChecked();
    await expect(page.locator('tbody tr')).toHaveCount(5);
    await expect(page.getByRole('status')).toContainText('5 con excepciones');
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
    await entrar(page, FLOTA('', 'desde=2026-10-05&hasta=2026-10-05'));
    await expect(
      page.getByText('Ningún detector requiere atención', { exact: false }),
    ).toBeVisible();
    await expect(page.getByRole('status')).toContainText('0 de 1 detectores');
    await page.screenshot({ path: `${SALIDA}/EV-CP-577_flota-conforme.png`, fullPage: true });
  });

  test('un periodo sin lecturas dice que no hay mediciones válidas', async ({ page }) => {
    await entrar(page, FLOTA('', 'desde=2026-11-01&hasta=2026-11-01'));
    await expect(
      page.getByText('No hay mediciones válidas en este periodo', { exact: false }),
    ).toBeVisible();
    await page.screenshot({ path: `${SALIDA}/EV-CP-576_sin-mediciones.png`, fullPage: true });
  });
});

test.describe('CP-586 · CA-02: detector parado con la calibración vencida', () => {
  test('SS23-PARADO no sale como excepción ni en la flota completa', async ({ page }) => {
    await entrar(page, FLOTA());
    await expect(page.getByRole('link', { name: 'SS23-PARADO', exact: true })).toHaveCount(0);
    await casilla(page).click();
    await page.waitForURL(/soloExcepciones=false/);
    await expect(page.locator('tbody tr')).toHaveCount(7);
    await expect(page.getByRole('link', { name: 'SS23-PARADO', exact: true })).toHaveCount(0);
    await page.screenshot({ path: `${SALIDA}/EV-DEF-75_parado-vencido-ausente.png`, fullPage: true });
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
    await expect(page.locator('tbody tr')).toHaveCount(5);
    await page.screenshot({ path: `${SALIDA}/EV-CP-584_movil-375.png`, fullPage: true });
  });

  test('U8: la casilla no refleja su estado hasta que termina la navegación', async ({ page }) => {
    await entrar(page, FLOTA());
    const cb = casilla(page);
    await cb.click();
    // Sigue marcada mientras viaja el router.replace: no hay respuesta inmediata.
    expect(await cb.isChecked()).toBe(true);
    await page.waitForURL(/soloExcepciones=false/);
    await expect(cb).not.toBeChecked();
  });

  test('U5: editar las fechas sin consultar y marcar la casilla aplica el rango no confirmado', async ({ page }) => {
    await entrar(page, FLOTA());
    await page.locator('input[type="date"]').first().fill('2026-10-05');
    await page.locator('input[type="date"]').nth(1).fill('2026-10-05');
    // No se pulsa «Consultar flota»: solo se desmarca la casilla.
    await casilla(page).click();
    await page.waitForURL(/soloExcepciones=false/);
    const q = new URL(page.url()).searchParams;
    expect([q.get('desde'), q.get('hasta')]).toEqual(['2026-10-05', '2026-10-05']);
    await page.screenshot({
      path: `${SALIDA}/EV-OBS_casilla-aplica-fechas-sin-consultar.png`,
      fullPage: true,
    });
  });

  test('U6: el campo «Hasta» no impide pedir más de 31 días; el error llega del servidor', async ({ page }) => {
    await entrar(page, FLOTA());
    await page.locator('input[type="date"]').first().fill('2026-10-01');
    await page.locator('input[type="date"]').nth(1).fill('2026-12-01');
    await expect(page.locator('input[type="date"]').nth(1)).not.toHaveAttribute('max', /.+/);
    await page.getByRole('button', { name: 'Consultar flota' }).click();
    await expect(page.getByText('31 días', { exact: false })).toBeVisible({ timeout: 30_000 });
    await page.screenshot({ path: `${SALIDA}/EV-CP-584_tope-31-dias.png`, fullPage: true });
  });
});

test.describe('CP-574 y CP-575 · CA-02: el endpoint por HTTP real', () => {
  test('sin sesión responde 401', async ({ request }) => {
    expect((await request.get(`${API}?${RANGO}`)).status()).toBe(401);
  });

  test('valores aceptados del parámetro responden 200 y filtran', async ({ page }) => {
    await entrar(page, '/');
    for (const [valor, filas] of [
      ['true', 5],
      ['1', 5],
      ['false', 7],
      ['0', 7],
    ]) {
      const r = await page.request.get(`${API}?${RANGO}&soloExcepciones=${valor}`);
      expect(r.status(), valor).toBe(200);
      const cuerpo = await r.json();
      expect(cuerpo.equipos.length, valor).toBe(filas);
      expect(cuerpo.totalEquipos, valor).toBe(7);
      expect(cuerpo.equiposConExcepciones, valor).toBe(5);
    }
  });

  test('omitir el parámetro conserva el contrato previo', async ({ page }) => {
    await entrar(page, '/');
    const cuerpo = await (await page.request.get(`${API}?${RANGO}`)).json();
    expect(cuerpo.equipos.length).toBe(7);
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
