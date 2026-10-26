import { expect, request, test, type APIRequestContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

// SIG-827 · HU-11: alarmas, picos y ráfagas entre dos puntos de 5 min, contra la API real de SIGMA local.
// Series sintéticas de MINSUR del 23/10/2026 (datos.sql), una lectura cada 5 min y una ráfaga cada 10 s:
//   QA-EQ-004 · O2: el ejemplo real de la HU («High threshold detected» a las 06:39:14 con 19.5 %vol).
//   QA-EQ-003 · H2S: cruza 10 ppm a las 09:01:10 y llega a 12.6 a las 09:01:40; los puntos de 09:00 y 09:05 son 1.0.
const API = 'http://localhost:3001';
const WEB = 'http://localhost:3002';
const RUTA = 'monitoreo/analisis-datos';
const CLAVE = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8')
  .match(/const password = '([^']+)'/)![1];
const DIA = { desde: '2026-10-23T00:00', hasta: '2026-10-24T00:00' };

let elena: APIRequestContext; // supervisor (higienista)

async function get(ruta: string, params: Record<string, string>) {
  const r = await elena.get(`${RUTA}/${ruta}`, { params });
  expect(r.status()).toBe(200);
  return r.json();
}

test.describe.serial('HU-11 · eventos y alarmas dentro del intervalo', () => {
  test.beforeAll(async () => {
    elena = await request.newContext({ baseURL: API, extraHTTPHeaders: { 'X-Forwarded-For': '203.0.113.95' } });
    expect((await elena.post('auth/login', { data: { email: 'minsur.higienista@local.test', password: CLAVE } })).status()).toBeLessThan(300);
  });
  test.afterAll(async () => { await elena?.dispose(); });

  test('«forzar la data»: el pico de 12.6 ppm entre los puntos de 09:00 y 09:05 (1.0 ppm) no se aplana', async () => {
    const s = await get('serie', { equipo: 'QA-EQ-003', gas: 'H2S' });
    const h9 = s.horas.find((h: { hora: string }) => h.hora === '2026-10-23T09:00:00');
    test.info().annotations.push({ type: 'hora 09', description: `promedio ${h9.promedio.toFixed(2)} · máximo ${h9.maximo} · fuera de límite ${h9.fueraLimite}` });
    expect(s.puntos).toHaveLength(41); // 25 puntos de 5 min + 16 de la ráfaga, sin muestrear
    expect(s.puntos).toContainEqual(['2026-10-23T09:01:40', 12.6]);
    expect(s.exposicion.pico).toEqual({ valor: 12.6, hora: '2026-10-23T09:01:40' });
    expect(h9.promedio).toBeLessThan(2);
    expect(h9.maximo).toBe(12.6);
    expect(h9.fueraLimite).toBe(true);
  });

  test('CA 1: la serie trae los eventos del detector con su hora al segundo', async () => {
    const o2 = await get('serie', { equipo: 'QA-EQ-004', gas: 'O2' });
    expect(o2.eventos).toEqual([
      { t: '2026-10-23T06:39:14', evento: 'High threshold detected', valor: 19.5, esPrueba: false },
      { t: '2026-10-23T06:39:24', evento: 'Peak reading', valor: 19.5, esPrueba: false },
    ]);
    const h2s = await get('serie', { equipo: 'QA-EQ-003', gas: 'H2S' });
    expect(h2s.eventos.map((e: { t: string; evento: string }) => `${e.t} ${e.evento}`))
      .toEqual(['2026-10-23T09:01:10 High threshold detected', '2026-10-23T09:01:40 Peak reading']);
  });

  test('CA 2: la alarma trae el instante exacto del cruce y el peor valor (ejemplo real de O2)', async () => {
    const { alarmas } = await get('alarmas', { equipo: 'QA-EQ-004', ...DIA });
    test.info().annotations.push({ type: 'alarma O2', description: JSON.stringify(alarmas[0]) });
    expect(alarmas).toHaveLength(1);
    expect(alarmas[0]).toMatchObject({ gas: 'O2', sentido: 'bajo', umbral: 19.5, inicio: '2026-10-23T06:39:14', pico: 19.5, picoEn: '2026-10-23T06:39:14' });
    expect(alarmas[0].eventos).toEqual(['High threshold detected', 'Peak reading']);
  });

  test('CA 2: en H2S el cruce (09:01:10) y el peor valor (12.6 a las 09:01:40) se distinguen', async () => {
    const { alarmas } = await get('alarmas', { equipo: 'QA-EQ-003', ...DIA });
    test.info().annotations.push({ type: 'alarma H2S', description: JSON.stringify(alarmas[0]) });
    expect(alarmas).toHaveLength(1);
    expect(alarmas[0]).toMatchObject({ gas: 'H2S', sentido: 'sobre', umbral: 10, inicio: '2026-10-23T09:01:10', fin: '2026-10-23T09:02:10', pico: 12.6, picoEn: '2026-10-23T09:01:40', duracionSeg: 60 });
  });

  test('CA 3: la ráfaga de una lectura cada 10 s llega como tramo para sombrear', async () => {
    const o2 = await get('serie', { equipo: 'QA-EQ-004', gas: 'O2' });
    expect(o2.rafagas).toEqual([{ inicio: '2026-10-23T06:38:34', fin: '2026-10-23T06:41:04', lecturas: 17 }]);
    const h2s = await get('serie', { equipo: 'QA-EQ-003', gas: 'H2S' });
    expect(h2s.rafagas).toEqual([{ inicio: '2026-10-23T09:00:00', fin: '2026-10-23T09:02:40', lecturas: 17 }]);
  });

  test('CA 3: una serie sin ráfagas no trae tramos sombreados', async () => {
    const s = await get('serie', { equipo: 'QA-EQ-001', gas: 'H2S' });
    expect(s.rafagas).toEqual([]);
  });

  async function abrir(page: Page, equipo: string) {
    await page.goto(`${WEB}/login`);
    await page.locator('input[type="email"]').fill('minsur.higienista@local.test');
    await page.locator('input[type="password"]').fill(CLAVE);
    await page.getByRole('button', { name: /Ingresar al sistema/ }).click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 });
    await page.goto(`${WEB}/espacios/MINSUR/analisis-datos`);
    await page.getByLabel('Equipo').selectOption(equipo);
  }

  test('pantalla (H2S): el gráfico principal marca la alarma y sombrea la ráfaga; la tabla la pone en el bloque de las 9 con el detalle', async ({ page }) => {
    await abrir(page, 'QA-EQ-003');
    await expect(page.getByText(/fuera de límite en 1 hora/).first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: /^Detalle/ }).first().click();
    await expect(page.getByText(/El detector registró .*High threshold detected.* 9:01:10.* 10[.,]4/).first()).toBeVisible();
    await test.info().attach('aviso-alarma-h2s', { body: await page.screenshot(), contentType: 'image/png' });
    // La leyenda del gráfico principal (el primero) solo aparece si la serie trae ráfagas.
    await expect(page.getByText(/Punto rojo: lectura que tocó o pasó el límite/).first()).toBeVisible();
    await expect(page.getByText(/Franja celeste: ráfaga de lecturas/).first()).toBeVisible();
    await page.getByText(/^Lectura instantánea · H₂S/).first().scrollIntoViewIfNeeded();
    await test.info().attach('grafico-principal-h2s', { body: await page.screenshot(), contentType: 'image/png' });

    const tabla = page.locator('main');
    const fila9 = page.getByRole('row', { name: /^9:00\s?a\.\s?m\.\s–\s10:00/ });
    await expect(fila9.getByText('1 alarma · H₂S')).toBeVisible();
    await expect(fila9.getByText(/alarma de H₂S de las 9:01:10/)).toBeVisible();
    await fila9.getByRole('button', { name: /^9:00/ }).click();
    await expect(tabla.getByText(/Alarma de H₂S: subió a 12[.,]6 ppm a las 9:01:40/).first()).toBeVisible();
    await expect(tabla.getByText(/A las 9:01:10.* el detector dio la alarma/).first()).toBeVisible();
    await tabla.getByText(/Alarma de H₂S: subió a/).first().scrollIntoViewIfNeeded();
    await test.info().attach('tabla-detalle-h2s', { body: await page.screenshot(), contentType: 'image/png' });
  });

  test('pantalla (O2, ejemplo real): alarma de las 6:39:14 con 19.5 %vol en el gráfico y en la tabla', async ({ page }) => {
    await abrir(page, 'QA-EQ-004');
    await expect(page.getByText(/fuera de límite en 1 hora/).first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: /^Detalle/ }).first().click();
    await expect(page.getByText(/El detector registró .*High threshold detected.* 6:39:14.* 19[.,]5/).first()).toBeVisible();
    await page.getByText(/^Lectura instantánea · O₂/).first().scrollIntoViewIfNeeded();
    await test.info().attach('grafico-principal-o2', { body: await page.screenshot(), contentType: 'image/png' });
    const tabla = page.locator('main');
    const fila6 = page.getByRole('row', { name: /^6:00\s?a\.\s?m\.\s–\s7:00/ });
    await expect(fila6.getByText('1 alarma · O₂')).toBeVisible();
    await fila6.getByRole('button', { name: /^6:00/ }).click();
    await expect(tabla.getByText(/Alarma de O₂: bajó a 19[.,]5 %vol a las 6:39:14/).first()).toBeVisible();
    await tabla.getByText(/Alarma de O₂: bajó a/).first().scrollIntoViewIfNeeded();
    await test.info().attach('tabla-detalle-o2', { body: await page.screenshot(), contentType: 'image/png' });
  });

  test('pantalla: la vista «Por hora» del gráfico principal', async ({ page }) => {
    await abrir(page, 'QA-EQ-003');
    await page.getByRole('tab', { name: 'Por hora' }).click();
    await page.getByText(/^Promedio por hora · H₂S/).first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(1500);
    await test.info().attach('grafico-por-hora-h2s', { body: await page.screenshot(), contentType: 'image/png' });
  });
});
