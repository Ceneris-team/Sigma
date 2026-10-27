import { expect, request, test, type APIRequestContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

// SIG-825 · HT-91: jornada, TWA y ajuste Brief & Scala por día en rangos largos, contra la API real de SIGMA local.
// datos.sql: H2S de 4 ppm cada 5 min (límite TWA base 10 ppm).
//   QA-EQ-005: 24/10 8 h, 25/10 12 h y 26/10 10 h · QA-EQ-006: 27/10 20 h · QA-EQ-007: turno 28/10 22:00 → 29/10 06:00.
const API = 'http://localhost:3001';
const WEB = 'http://localhost:3002';
const RUTA = 'monitoreo/analisis-datos';
const CLAVE = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8')
  .match(/const password = '([^']+)'/)![1];

let elena: APIRequestContext; // supervisor (higienista)

type Jornada = { fecha: string; inicio: string; fin: string; jornadaHoras: number; horasReparto: number; factorJornada: number;
  limiteTwa: number | null; twa: number | null; porcentajeDelLimite: number | null; confiable: boolean; motivo: string | null };

async function serie(equipo: string, extra: Record<string, string> = {}) {
  const r = await elena.get(`${RUTA}/serie`, { params: { equipo, gas: 'H2S', ...extra } });
  expect(r.status()).toBe(200);
  return r.json();
}
const resumen = (j: Jornada) => `${j.fecha} ${j.inicio.slice(11, 16)}–${j.fin.slice(11, 16)} · ${j.jornadaHoras.toFixed(2)} h · TWA ${j.twa?.toFixed(2)} · límite ${j.limiteTwa} (×${j.factorJornada.toFixed(2)}) · ${j.porcentajeDelLimite?.toFixed(0)} % · confiable ${j.confiable}`;

test.describe.serial('HT-91 · jornada por día en rangos largos', () => {
  test.beforeAll(async () => {
    elena = await request.newContext({ baseURL: API, extraHTTPHeaders: { 'X-Forwarded-For': '203.0.113.96' } });
    expect((await elena.post('auth/login', { data: { email: 'minsur.higienista@local.test', password: CLAVE } })).status()).toBeLessThan(300);
  });
  test.afterAll(async () => { await elena?.dispose(); });

  test('CA 1: un rango de 3 días da 3 TWA, cada uno con su jornada medida y su límite ajustado', async () => {
    const s = await serie('QA-EQ-005');
    const j: Jornada[] = s.jornadas;
    for (const x of j) test.info().annotations.push({ type: 'jornada', description: resumen(x) });
    expect(j.map((x) => x.fecha)).toEqual(['2026-10-24', '2026-10-25', '2026-10-26']);
    expect(j.map((x) => x.jornadaHoras)).toEqual([8, 12, 10]);
    expect(j.map((x) => x.twa)).toEqual([4, 4, 4]);
    expect(j.map((x) => x.factorJornada.toFixed(2))).toEqual(['1.00', '0.50', '0.70']);
    expect(j.map((x) => Math.round(x.limiteTwa! * 100) / 100)).toEqual([10, 5, 7]);
    expect(j.every((x) => x.confiable)).toBe(true);
  });

  test('CA 1: el TWA de arriba es el de la jornada con mayor proporción de su límite (25/10: 4 de 5 ppm)', async () => {
    const s = await serie('QA-EQ-005');
    expect(s.exposicion.twa).toMatchObject({ valor: 4, fecha: '2026-10-25', confiable: true });
    expect(s.jornadaHoras).toBe(12);
    expect(s.umbral.twa).toBe(5);
  });

  test('CA 1: pedir un solo día da el mismo TWA que dentro del rango de 3 días', async () => {
    const solo = await serie('QA-EQ-005', { desde: '2026-10-26T00:00', hasta: '2026-10-27T00:00' });
    expect(solo.jornadas).toHaveLength(1);
    expect(solo.jornadas[0]).toMatchObject({ fecha: '2026-10-26', jornadaHoras: 10, twa: 4 });
    expect(solo.exposicion.twa.valor).toBe(4);
  });

  test('CA 2: ninguna jornada se topa en 16 h por sumar días (el rango de 3 días dura 58 h)', async () => {
    const s = await serie('QA-EQ-005');
    expect(Math.max(...s.jornadas.map((x: Jornada) => x.jornadaHoras))).toBe(12);
    expect(s.jornadas.every((x: Jornada) => x.horasReparto === Math.max(8, x.jornadaHoras))).toBe(true);
  });

  test('CA 2: un día real de 20 h conserva sus 20 h (no se topa en 16) y su factor 0.1', async () => {
    const s = await serie('QA-EQ-006');
    const [j]: Jornada[] = s.jornadas;
    test.info().annotations.push({ type: 'jornada', description: resumen(j) });
    expect(s.jornadas).toHaveLength(1);
    expect(j).toMatchObject({ jornadaHoras: 20, horasReparto: 20, factorJornada: 0.1, limiteTwa: 1, twa: 4 });
  });

  test('regla de día calendario: un turno de 22:00 a 06:00 se parte en dos jornadas', async () => {
    const s = await serie('QA-EQ-007');
    const j: Jornada[] = s.jornadas;
    for (const x of j) test.info().annotations.push({ type: 'jornada', description: resumen(x) });
    expect(j.map((x) => x.fecha)).toEqual(['2026-10-28', '2026-10-29']);
    expect(j[0]).toMatchObject({ confiable: false });
    expect(j[0].motivo).toMatch(/6 h medidas/);
    expect(j[1]).toMatchObject({ jornadaHoras: 6, twa: 3, confiable: true });
    // Como un solo turno de 8 h a 4 ppm sería un TWA de 4: el día calendario lo deja en 3 (OBS-31).
    expect(s.exposicion.twa.valor).toBe(3);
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

  test('pantalla: la tabla «TWA por jornada» lista los 3 días y el gráfico deja elegir la jornada', async ({ page }) => {
    await abrir(page, 'QA-EQ-005');
    const tabla = page.getByRole('region', { name: 'TWA por jornada' });
    await expect(tabla).toBeVisible({ timeout: 30_000 });
    await expect(tabla.locator('tbody tr')).toHaveCount(3);
    for (const dia of ['24', '25', '26']) await expect(tabla.locator('tbody tr').filter({ hasText: new RegExp(`${dia}`) }).first()).toBeVisible();
    await tabla.scrollIntoViewIfNeeded();
    await test.info().attach('twa-por-jornada', { body: await page.screenshot(), contentType: 'image/png' });

    const selector = page.getByLabel('Jornada del gráfico');
    await expect(selector.locator('option')).toHaveCount(3);
    await selector.selectOption({ index: 2 });
    await selector.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1000);
    await test.info().attach('grafico-jornada-26', { body: await page.screenshot(), contentType: 'image/png' });
  });

  test('pantalla: el turno de noche aparece como dos jornadas', async ({ page }) => {
    await abrir(page, 'QA-EQ-007');
    const tabla = page.getByRole('region', { name: 'TWA por jornada' });
    await expect(tabla).toBeVisible({ timeout: 30_000 });
    await expect(tabla.locator('tbody tr')).toHaveCount(2);
    await tabla.scrollIntoViewIfNeeded();
    await test.info().attach('turno-noche', { body: await page.screenshot(), contentType: 'image/png' });
  });
});
