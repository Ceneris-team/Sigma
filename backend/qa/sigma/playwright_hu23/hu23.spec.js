// SIG-815 · HU-23: API por HTTP real y pantalla, con la sesión real del login.
// Los datos salen de sembrar.cjs; la clave de prueba, de QA_HU23_CLAVE.
import { test, expect } from '@playwright/test';

const CLAVE = process.env.QA_HU23_CLAVE;
// `nest --watch` reinicia el API si algo se escribe bajo backend/: las salidas van fuera y se copian al final.
const SALIDA = process.env.QA_HU23_SALIDA;
const API = '/api/monitoreo/analisis-datos/flota';
const RANGO = 'desde=2026-10-01&hasta=2026-10-01';
const FLOTA = (extra = '') => `/espacios/QA23A/analisis-datos/flota?${RANGO}${extra}`;

async function entrar(page, email, destino) {
  await page.goto(`/login?next=${encodeURIComponent(destino)}`);
  await page.getByPlaceholder('usuario@sigma.pe').fill(email);
  await page.locator('input[type="password"]').fill(CLAVE);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 });
  if (destino !== '/') await page.goto(destino);
}

test.describe('CP-043 · seguridad del endpoint por HTTP real', () => {
  test('sin sesión responde 401', async ({ request }) => {
    expect((await request.get(`${API}?${RANGO}`)).status()).toBe(401);
  });

  test('un rol sin campo.fichas_revisar recibe 403', async ({ page }) => {
    await entrar(page, 'monitor.a@qa23.test', '/');
    expect((await page.request.get(`${API}?${RANGO}`)).status()).toBe(403);
  });

  test('un espacio sin el módulo recibe 403', async ({ page }) => {
    await entrar(page, 'lider.b@qa23.test', '/');
    expect((await page.request.get(`${API}?${RANGO}`)).status()).toBe(403);
  });

  test('un rol con el módulo oculto recibe 403', async ({ page }) => {
    await entrar(page, 'lider.c@qa23.test', '/');
    expect((await page.request.get(`${API}?${RANGO}`)).status()).toBe(403);
  });

  test('el líder no alcanza otro espacio con la cabecera X-Programa', async ({ page }) => {
    await entrar(page, 'lider.a@qa23.test', '/');
    const r = await page.request.get(`${API}?desde=2026-08-24&hasta=2026-08-24`, { headers: { 'X-Programa': 'MINSUR' } });
    expect(r.status()).toBe(200);
    expect((await r.json()).totalEquipos).toBe(0);
  });

  test('entradas inválidas responden 400 y no 500', async ({ page }) => {
    await entrar(page, 'lider.a@qa23.test', '/');
    for (const q of ['desde=2026-02-30&hasta=2026-03-01', 'desde=2026-10-02&hasta=2026-10-01', 'desde=2026-10-01&hasta=2026-11-01', `${RANGO}&soloExcepciones=si`, '']) {
      expect((await page.request.get(`${API}?${q}`)).status(), q).toBe(400);
    }
  });
});

test.describe('CP-044 · CA-03: del detector a su serie', () => {
  test('el clic abre la serie con espacio, detector, gas y fechas aplicados', async ({ page }) => {
    await entrar(page, 'lider.a@qa23.test', FLOTA());
    await expect(page.getByRole('heading', { name: 'Vista de flota' })).toBeVisible();
    await page.getByRole('link', { name: 'QA-ALARMA' }).click();
    await page.waitForURL(/\/espacios\/QA23A\/analisis-datos\?/);
    const url = new URL(page.url());
    expect(Object.fromEntries(url.searchParams)).toEqual({
      equipo: 'QA-ALARMA', gas: 'H2S', desde: '2026-10-01T00:00:00', hasta: '2026-10-01T23:59:59',
    });
    await expect(page.locator('select').filter({ hasText: 'QA-ALARMA' }).first()).toHaveValue('QA-ALARMA');
    await expect(page.locator('input[type="datetime-local"]').first()).toHaveValue(/^2026-10-01T00:00/);
    await expect(page.locator('input[type="datetime-local"]').nth(1)).toHaveValue(/^2026-10-01T23:59/);
    await expect(page.getByText('9 lecturas, 01-oct', { exact: false })).toBeVisible();
    await page.screenshot({ path: `${SALIDA}/EV-CP-044_serie-con-filtros.png`, fullPage: true });
  });

  test('un detector sin alarmas abre su primer gas', async ({ page }) => {
    await entrar(page, 'lider.a@qa23.test', FLOTA('&soloExcepciones=false'));
    await page.getByRole('link', { name: 'QA-LIMPIO' }).click();
    await page.waitForURL(/equipo=QA-LIMPIO/);
    expect(new URL(page.url()).searchParams.get('gas')).toBe('H2S');
  });

  test('«Volver al análisis» y «Vista de flota» conservan el periodo', async ({ page }) => {
    await entrar(page, 'lider.a@qa23.test', FLOTA());
    await page.getByRole('link', { name: 'QA-ALARMA' }).click();
    await page.waitForURL(/equipo=QA-ALARMA/);
    await page.getByRole('link', { name: 'Vista de flota' }).click();
    await page.waitForURL(/analisis-datos\/flota/);
    const q = new URL(page.url()).searchParams;
    expect([q.get('desde'), q.get('hasta')]).toEqual(['2026-10-01', '2026-10-01']);
  });
});

test.describe('CP-045 · pantalla de flota: filtro, motivos y vacíos', () => {
  test('abre filtrada, y el filtro quita y devuelve a los equipos sin excepciones', async ({ page }) => {
    await entrar(page, 'lider.a@qa23.test', FLOTA());
    const estado = page.getByRole('status');
    await expect(estado).toContainText('4 de 6 detectores');
    await expect(estado).toContainText('4 con excepciones');
    const filtro = page.getByLabel('Solo excepciones');
    await expect(filtro).toBeChecked();
    await expect(page.getByRole('link', { name: 'QA-LIMPIO' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'QA-PORVENCER' })).toHaveCount(0);
    await page.screenshot({ path: `${SALIDA}/EV-CP-045_solo-excepciones.png`, fullPage: true });
    await filtro.click();
    await expect(estado).toContainText('6 de 6 detectores');
    await expect(page.getByRole('link', { name: 'QA-LIMPIO' })).toBeVisible();
    await expect(page.getByRole('row', { name: /QA-LIMPIO/ })).toContainText('Sin excepciones');
    await expect(page.getByRole('row', { name: /QA-PORVENCER/ })).toContainText('Por vencer');
    await page.screenshot({ path: `${SALIDA}/EV-CP-045_toda-la-flota.png`, fullPage: true });
    await page.getByLabel('Solo excepciones').click();
    await expect(estado).toContainText('4 de 6 detectores');
  });

  test('cada fila muestra sus cuatro indicadores y sus motivos', async ({ page }) => {
    await entrar(page, 'lider.a@qa23.test', FLOTA());
    await expect(page.getByRole('columnheader', { name: 'Alarmas' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Horas fuera de límite' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Jornadas sin registrar' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Calibración' })).toBeVisible();
    await expect(page.getByRole('row', { name: /QA-ALARMA/ })).toContainText('Fuera de límite');
    await expect(page.getByRole('row', { name: /QA-VENCIDO/ })).toContainText('Calibración vencida');
    await expect(page.getByRole('row', { name: /QA-SINCERT/ })).toContainText('Sin certificado');
    await expect(page.getByRole('row', { name: /QA-SINREG/ })).toContainText('Sin registro de seguridad');
  });

  test('una flota sin excepciones y un periodo sin datos lo dicen', async ({ page }) => {
    await entrar(page, 'lider.a@qa23.test', '/espacios/QA23A/analisis-datos/flota?desde=2026-10-05&hasta=2026-10-05');
    await expect(page.getByText('Ningún detector requiere atención', { exact: false })).toBeVisible();
    await page.goto('/espacios/QA23A/analisis-datos/flota?desde=2026-11-20&hasta=2026-11-21');
    await expect(page.getByText('No hay mediciones válidas en este periodo', { exact: false })).toBeVisible();
  });

  test('un rango de más de 31 días muestra el error y no rompe la pantalla', async ({ page }) => {
    await entrar(page, 'lider.a@qa23.test', '/espacios/QA23A/analisis-datos/flota?desde=2026-10-01&hasta=2026-11-15');
    await expect(page.getByText('hasta 31 días', { exact: false }).nth(0)).toBeVisible();
    await expect(page.getByText('La vista de flota admite hasta 31 días.')).toBeVisible();
  });

  test('sin sesión la pantalla lleva al login', async ({ page }) => {
    await page.goto(FLOTA());
    await page.waitForURL(/\/login/);
  });
});
