/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-18 (HT-06) · Ronda 2: Análisis de gases → Jornadas en la página completa,
 * con login real, API y PostgreSQL. Lecturas de QA-A iguales a las de la ronda 1.
 * Los datos los crea sembrar-ss18.cjs en una base desechable.
 */
const path = require('node:path');
const fs = require('node:fs');
const { test, expect } = require('playwright/test');

const OUT = process.env.SS18_OUT;
const RUTA = '/api/monitoreo/analisis-datos/jornadas/agrupadas';
const { A, B, clave: CLAVE } = JSON.parse(fs.readFileSync(process.env.SS18_DATOS, 'utf8'));
let contexto, page;
const foto = (n) => page.screenshot({ path: path.join(OUT, test.info().repeatEachIndex ? '_tmp_' + n : n), fullPage: true });

async function entrar(e, p) {
  await p.goto('/login', { waitUntil: 'networkidle' });
  await p.locator('input[type="email"]').fill(e.email);
  await p.locator('input[type="password"]').fill(CLAVE);
  await p.locator('button[type="submit"]').click();
  // La entrada termina en /inicio; navegar antes cancela la carga del espacio.
  await p.waitForURL(/\/inicio$/, { timeout: 30_000 });
  await p.getByRole('navigation').getByRole('link').first().waitFor({ timeout: 20_000 });
}
const seccion = () => page.getByRole('region', { name: 'Registros por jornada' });
const abrir = async (equipo, gas) => {
  await page.goto(`/espacios/${A.codigo}/analisis-datos/jornadas?equipo=${equipo}&gas=${gas}`);
  await expect(seccion()).toBeVisible({ timeout: 20_000 });
};
/** Hace la acción y devuelve la petición de agrupación que cumple el filtro. */
async function pide(accion, cumple = () => true) {
  const espera = page.waitForResponse((r) => r.url().includes(RUTA) && cumple(new URL(r.url()).searchParams), { timeout: 15_000 });
  await accion();
  const r = await espera;
  return { status: r.status(), q: Object.fromEntries(new URL(r.url()).searchParams) };
}
const filas = async () => {
  await expect(seccion().getByText('Agrupando registros…')).toHaveCount(0);
  return seccion().locator('tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.children].map((td) => td.textContent.trim())));
};
const conteos = async () => (await filas()).map((f) => Number(f[5]));
const desde = () => page.getByLabel('Desde', { exact: true });
const hasta = () => page.getByLabel('Hasta', { exact: true });
const agrupar = (v) => seccion().getByLabel('Agrupar por').selectOption(v);

test.describe.configure({ mode: 'default' });
test.beforeAll(async ({ browser }) => {
  contexto = await browser.newContext();
  page = await contexto.newPage();
  await entrar(A, page);
});
test.afterAll(async () => {
  await contexto?.close();
});

test('Sanity · rango válido 200 y fecha imposible 400', async () => {
  const bien = await page.request.get(`${RUTA}?desde=2026-01-01&hasta=2026-01-31&equipo=QA-A&gas=CO`);
  expect(bien.status()).toBe(200);
  expect((await bien.json()).map((f) => f.lecturas)).toEqual([5, 3, 1]);
  expect((await page.request.get(`${RUTA}?desde=2026-02-30&hasta=2026-03-01`)).status()).toBe(400);
});

test('CP-386 · DEF-48: Hasta con fecha y hora muestra las jornadas por día y por turno', async () => {
  await abrir('QA-A', 'CO');
  await desde().fill('2026-01-01T00:00');
  const dia = await pide(() => hasta().fill('2026-01-31T23:59'), (q) => q.get('hasta') === '2026-01-31' && q.get('desde') === '2026-01-01');
  expect(dia.status).toBe(200);
  expect(dia.q).toMatchObject({ desde: '2026-01-01', hasta: '2026-01-31', agrupacion: 'dia' });
  await expect(hasta()).toHaveValue(/2026-01-31T23:59/);
  expect(await conteos()).toEqual([5, 3, 1]);
  await foto('EV-CP-386_dia_r2.png');

  const t12 = await pide(() => agrupar('turno'), (q) => q.get('agrupacion') === 'turno');
  expect(t12.status).toBe(200);
  expect(t12.q).toMatchObject({ desde: '2026-01-01', hasta: '2026-01-31', inicioTurno: '06:00', horasTurno: '12' });
  expect(await conteos()).toEqual([2, 4, 1, 2]);
  const ultimo = (await filas()).at(-1);
  expect(ultimo.slice(1, 5)).toEqual(['2026-01-31 18:00:00', '2026-02-01 06:00:00', '2026-01-31 18:00:00', '2026-02-01 00:00:00']);
  await foto('EV-CP-386_turno12_r2.png');

  const t8 = await pide(() => seccion().getByLabel('Duración del turno').selectOption('8'), (q) => q.get('horasTurno') === '8');
  expect(t8.status).toBe(200);
  expect(await conteos()).toEqual([1, 2, 3, 1, 1, 1]);
  await foto('EV-CP-386_turno8_r2.png');
  await expect(seccion().getByRole('alert')).toHaveCount(0);
  fs.writeFileSync(path.join(OUT, (test.info().repeatEachIndex ? '_tmp_' : '') + 'EV-CP-386_red_r2.json'), JSON.stringify({ dia, turno12: t12, turno8: t8 }, null, 2));
});

test('CP-409 · cambiar rango, detector y gas y quitar fechas actualiza la tabla sin mezclar', async () => {
  await abrir('QA-A', 'CO');
  await pide(() => hasta().fill('2026-01-01T12:00'), (q) => q.get('hasta') === '2026-01-01');
  expect(await conteos()).toEqual([5]);
  await pide(() => page.getByRole('button', { name: 'Quitar fechas' }).click(), (q) => q.get('hasta') === '2026-02-01');
  expect(await conteos()).toEqual([5, 3, 1, 1]);
  await pide(() => page.locator('label', { hasText: /^\s*Equipo/ }).locator('select').selectOption('QA-B'), (q) => q.get('equipo') === 'QA-B');
  await expect.poll(async () => (await filas()).every((f) => f[0] === 'QA-B')).toBe(true);
  await pide(() => page.getByLabel('Gas', { exact: true }).selectOption('H2S'), (q) => q.get('gas') === 'H2S');
  await expect.poll(async () => (await filas()).map((f) => [f[5], f[6]])).toEqual([['1', 'H2S']]);
  // La respuesta lenta de «día» llega después de elegir «turno»: no debe pisarla.
  await abrir('QA-A', 'CO');
  await agrupar('turno');
  await expect.poll(conteos).toEqual([2, 4, 1, 2]);
  await page.route(`**${RUTA}*agrupacion=dia*`, async (r) => { await new Promise((s) => setTimeout(s, 1500)); await r.continue(); });
  await agrupar('dia');
  await agrupar('turno');
  await page.waitForTimeout(2500);
  await page.unroute(`**${RUTA}*agrupacion=dia*`);
  expect(await conteos()).toEqual([2, 4, 1, 2]);
});

test('CP-411 · los límites de turno caen en un solo turno y el último se conserva completo', async () => {
  await abrir('QA-B', 'CO');
  await hasta().fill('2026-01-31T23:59');
  await pide(() => agrupar('turno'), (q) => q.get('agrupacion') === 'turno' && q.get('hasta') === '2026-01-31');
  // 05:59:59 del 01/02 pertenece al turno del 31/01; 06:00:00 ya es del siguiente y queda fuera.
  expect((await filas()).map((f) => [f[1], f[4], f[5]])).toEqual([['2026-01-31 18:00:00', '2026-02-01 05:59:59', '2']]);
  await foto('EV-CP-411_limites_r2.png');
});

test('CP-388 · sin sesión 401 y cada espacio ve solo sus lecturas', async ({ browser, playwright, baseURL }) => {
  const sin = await playwright.request.newContext({ baseURL });
  expect((await sin.get(`${RUTA}?desde=2026-01-01&hasta=2026-01-31`)).status()).toBe(401);
  await sin.dispose();
  const c = await browser.newContext();
  const p = await c.newPage();
  await entrar(B, p);
  await p.goto(`/espacios/${B.codigo}/analisis-datos/jornadas?equipo=QA-A&gas=CO`);
  const tabla = p.getByRole('region', { name: 'Registros por jornada' }).locator('tbody tr');
  await expect(tabla).toHaveCount(1, { timeout: 20_000 });
  await expect(tabla.locator('td').nth(5)).toHaveText('1');
  await expect(tabla.locator('td').nth(3)).toHaveText('2026-01-01 09:00:00');
  await c.close();
});

test('CP-410 · detector con más de 93 días: Jornadas abre mostrando jornadas', async () => {
  await abrir('QA-C', 'CO');
  await expect(seccion().getByText('Agrupando registros…')).toHaveCount(0);
  const alerta = await seccion().getByRole('alert').allTextContents();
  const n = (await filas()).length;
  await foto('EV-CP-410_mas_de_93_dias_r2.png');
  // ¿Hay salida en la misma pantalla? Acortar el rango a 93 días.
  await desde().fill('2025-09-29T00:00');
  await page.waitForTimeout(1500);
  const trasAcortar = (await filas()).length;
  fs.writeFileSync(path.join(OUT, (test.info().repeatEachIndex ? '_tmp_' : '') + 'EV-CP-410_observado_r2.json'), JSON.stringify({ diasImportados: 121, alertaAlAbrir: alerta, filasAlAbrir: n, filasTrasAcortarA93: trasAcortar }, null, 2));
  expect(trasAcortar, 'al acortar a 93 días sí hay filas').toBe(93);
  expect({ alerta, filas: n > 0 }, 'al abrir, sin tocar filtros').toEqual({ alerta: [], filas: true });
});

test('Usabilidad · textos de error, vacío, teclado y móvil', async () => {
  await abrir('QA-A', 'CO');
  await agrupar('turno');
  await seccion().getByLabel('Hora de inicio de un turno').fill('');
  await page.waitForTimeout(1000);
  const sinHora = await seccion().getByRole('alert').allTextContents();
  await foto('EV-US_sin_hora_r2.png');
  await abrir('QA-A', 'CO');
  await desde().fill('2026-01-10T00:00');
  await hasta().fill('2026-01-20T00:00');
  await page.waitForTimeout(1200);
  const vacio = await seccion().innerText();
  await hasta().fill('2026-01-05T00:00');
  await page.waitForTimeout(1200);
  const invertido = await page.getByRole('alert').allTextContents();
  await foto('EV-US_rango_invertido_r2.png');
  await abrir('QA-A', 'CO');
  await seccion().getByLabel('Agrupar por').focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Tab');
  const foco = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(600);
  await foto('EV-US_movil_r2.png');
  await page.setViewportSize({ width: 1440, height: 1000 });
  fs.writeFileSync(path.join(OUT, (test.info().repeatEachIndex ? '_tmp_' : '') + 'EV-US_textos_r2.json'), JSON.stringify({ sinHora, vacio: vacio.split('\n').at(-1), invertido, focoTrasTab: foco }, null, 2));
});
