/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-18 (HT-06) · Ronda 3: Análisis de gases → Jornadas en la página completa,
 * con login real, API y PostgreSQL. Lecturas de QA-A iguales a las de la ronda 1.
 * Los datos los crea sembrar-ss18-r3.cjs en una base desechable.
 */
const path = require('node:path');
const fs = require('node:fs');
const { test, expect } = require('playwright/test');

const OUT = process.env.SS18_OUT;
const RUTA = '/api/monitoreo/analisis-datos/jornadas/agrupadas';
const { A, B, clave: CLAVE, QA_M, lecturas: LECTURAS } = JSON.parse(fs.readFileSync(process.env.SS18_DATOS, 'utf8'));
let contexto, page;
const foto = (n, completa = true) => page.screenshot({ path: path.join(OUT, test.info().repeatEachIndex ? '_tmp_' + n : n), fullPage: completa });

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
  await foto('EV-CP-386_dia_r3.png');

  const t12 = await pide(() => agrupar('turno'), (q) => q.get('agrupacion') === 'turno');
  expect(t12.status).toBe(200);
  expect(t12.q).toMatchObject({ desde: '2026-01-01', hasta: '2026-01-31', inicioTurno: '06:00', horasTurno: '12' });
  expect(await conteos()).toEqual([2, 4, 1, 2]);
  const ultimo = (await filas()).at(-1);
  expect(ultimo.slice(1, 5)).toEqual(['2026-01-31 18:00:00', '2026-02-01 06:00:00', '2026-01-31 18:00:00', '2026-02-01 00:00:00']);
  await foto('EV-CP-386_turno12_r3.png');

  const t8 = await pide(() => seccion().getByLabel('Duración del turno').selectOption('8'), (q) => q.get('horasTurno') === '8');
  expect(t8.status).toBe(200);
  expect(await conteos()).toEqual([1, 2, 3, 1, 1, 1]);
  await foto('EV-CP-386_turno8_r3.png');
  await expect(seccion().getByRole('alert')).toHaveCount(0);
  fs.writeFileSync(path.join(OUT, (test.info().repeatEachIndex ? '_tmp_' : '') + 'EV-CP-386_red_r3.json'), JSON.stringify({ dia, turno12: t12, turno8: t8 }, null, 2));
});

test('CP-409 · cambiar rango, detector y gas y quitar fechas actualiza la tabla sin mezclar', async () => {
  await abrir('QA-A', 'CO');
  await pide(() => hasta().fill('2026-01-01T12:00'), (q) => q.get('hasta') === '2026-01-01');
  expect(await conteos()).toEqual([5]);
  await pide(() => page.getByRole('button', { name: 'Quitar fechas' }).click(), (q) => q.get('hasta') === '2026-02-01');
  expect(await conteos()).toEqual([5, 3, 1, 1]);
  await pide(() => page.getByLabel('Equipo', { exact: true }).selectOption('QA-B'), (q) => q.get('equipo') === 'QA-B');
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
  await foto('EV-CP-411_limites_r3.png');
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

const nav = () => seccion().getByRole('navigation', { name: 'Periodos de jornadas' });
const anteriores = () => nav().getByRole('button', { name: 'Fechas anteriores' });
const posteriores = () => nav().getByRole('button', { name: 'Fechas posteriores' });
const anota = (n, datos) => fs.writeFileSync(path.join(OUT, (test.info().repeatEachIndex ? '_tmp_' : '') + n), JSON.stringify(datos, null, 2));
/** Lo esperado, calculado aparte del SQL y del frontend: jornada → número de lecturas. */
function esperado(fechas, horas) {
  const H = 3600e3, salida = {};
  for (const f of fechas) {
    const t = Date.parse(f.replace(' ', 'T') + 'Z');
    const origen = horas === 24 ? 0 : 6 * H;
    const ini = new Date(Math.floor((t - origen) / (horas * H)) * horas * H + origen).toISOString().slice(0, 19).replace('T', ' ');
    salida[ini] = (salida[ini] ?? 0) + 1;
  }
  return salida;
}
async function modo(horas) {
  await agrupar(horas === 24 ? 'dia' : 'turno');
  if (horas !== 24) await seccion().getByLabel('Duración del turno').selectOption(String(horas));
}
/** Recorre todos los periodos hacia atrás y junta las filas. */
async function recorrer() {
  const paginas = [];
  for (;;) {
    paginas.push((await filas()).map((f) => [f[1], Number(f[5])]));
    if (!(await nav().count()) || (await anteriores().isDisabled())) return paginas;
    await anteriores().click();
  }
}

test('CP-410 · DEF-53: detector con 121 días, Jornadas abre mostrando jornadas', async () => {
  await abrir('QA-C', 'CO');
  await expect(seccion().getByText('Agrupando registros…')).toHaveCount(0);
  const alerta = await seccion().getByRole('alert').allTextContents();
  const n = (await filas()).length;
  const periodo = await nav().innerText();
  await foto('EV-CP-410_abre_r3.png', false);
  const antes = await pide(() => anteriores().click(), (q) => q.get('hasta') === '2025-09-28');
  const n2 = (await filas()).length;
  await foto('EV-CP-410_fechas_anteriores_r3.png', false);
  await desde().fill('2025-09-29T00:00');
  await expect.poll(async () => (await filas()).length).toBe(93);
  anota('EV-CP-410_observado_r3.json', { diasImportados: 121, alertaAlAbrir: alerta, filasAlAbrir: n, periodo, segundaConsulta: antes, filasFechasAnteriores: n2, filasTrasAcortarA93: 93 });
  expect({ alerta, n, n2 }).toEqual({ alerta: [], n: 93, n2: 28 });
});

test('CP-469 · 93, 94, 186 y 187 días: ninguna lectura se pierde ni se repite entre periodos', async () => {
  test.setTimeout(150_000);
  const resumen = [];
  for (const [equipo, fechas] of Object.entries(LECTURAS)) {
    await abrir(equipo, 'CO');
    for (const horas of [24, 12, 8]) {
      await modo(horas);
      while ((await nav().count()) && !(await posteriores().isDisabled())) await posteriores().click();
      const paginas = await recorrer();
      const todas = paginas.flat();
      resumen.push({ equipo, horas, periodos: paginas.length, filas: paginas.map((p) => p.length), lecturas: todas.reduce((s, f) => s + f[1], 0), sembradas: fechas.length });
      expect(new Set(todas.map((f) => f[0])).size, `${equipo} ${horas} h sin repetidas`).toBe(todas.length);
      expect(Object.fromEntries(todas), `${equipo} ${horas} h`).toEqual(esperado(fechas, horas));
      expect(paginas.length).toBe({ 'QA-P93': 1, 'QA-P94': 2, 'QA-P186': 2, 'QA-P187': 3 }[equipo]);
    }
  }
  anota('EV-CP-469_periodos_r3.json', resumen);
});

test('CP-470 · sin fechas elegidas, toda lectura del historial aparece en algún turno', async () => {
  await abrir('QA-M', 'CO');
  const dia = await conteos();
  await foto('EV-CP-470_dia_r3.png');
  await modo(12);
  await expect.poll(async () => (await filas()).length).toBeGreaterThan(0);
  const t12 = (await filas()).map((f) => [f[1], Number(f[5])]);
  await foto('EV-CP-470_turno12_r3.png');
  await modo(8);
  await page.waitForTimeout(800);
  const t8 = (await filas()).map((f) => [f[1], Number(f[5])]);
  const suma = (x) => x.reduce((s, f) => s + f[1], 0);
  anota('EV-CP-470_madrugada_r3.json', { sembradas: QA_M, porDia: dia, turno12: t12, turno8: t8, esperado12: esperado(QA_M, 12), esperado8: esperado(QA_M, 8) });
  expect(dia.reduce((a, b) => a + b, 0)).toBe(QA_M.length);
  expect({ t12: suma(t12), t8: suma(t8) }, 'lecturas visibles por turno').toEqual({ t12: QA_M.length, t8: QA_M.length });
});

test('CP-471 · navegar periodos y cambiar filtros no mezcla ni deja un periodo viejo', async () => {
  await abrir('QA-P187', 'CO');
  await expect(nav()).toContainText('Periodo 3 de 3');
  await expect(posteriores()).toBeDisabled();
  await anteriores().click();
  await expect(nav()).toContainText('Periodo 2 de 3');
  // Cambiar el modo conserva el periodo.
  await modo(12);
  await expect(nav()).toContainText('Periodo 2 de 3');
  // Cambiar de detector vuelve al periodo más reciente.
  await page.getByLabel('Equipo', { exact: true }).selectOption('QA-C');
  await expect(nav()).toContainText('Periodo 2 de 2');
  await modo(24);
  await expect.poll(async () => (await filas()).every((f) => f[0] === 'QA-C')).toBe(true);
  await anteriores().click();
  await expect(nav()).toContainText('Periodo 1 de 2');
  await expect(anteriores()).toBeDisabled();
  // Cambiar una fecha también vuelve al más reciente.
  await desde().fill('2025-09-02T00:00');
  await expect(nav()).toContainText('Periodo 2 de 2');
  // Con 93 días o menos no hay navegación.
  await desde().fill('2025-09-29T00:00');
  await expect(nav()).toHaveCount(0);
  await page.getByRole('button', { name: 'Quitar fechas' }).click();
  // OBS-235: al volver al mismo filtro reaparece el periodo que se había visto, no el más reciente.
  await expect(nav()).toContainText('de 2');
  const trasQuitar = await nav().locator('span').innerText();
  await foto('EV-CP-471_quitar_fechas_r3.png', false);
  anota('EV-CP-471_quitar_fechas_r3.json', { trasQuitar });
  if (await posteriores().isEnabled()) await posteriores().click();
  await expect(nav()).toContainText('Periodo 2 de 2');
  // La respuesta lenta del periodo viejo no pisa la del reciente.
  await page.route(`**${RUTA}*hasta=2025-09-28*`, async (r) => { await new Promise((s) => setTimeout(s, 1500)); await r.continue().catch(() => {}); });
  await anteriores().click();
  await posteriores().click();
  await page.waitForTimeout(2500);
  await page.unroute(`**${RUTA}*hasta=2025-09-28*`);
  expect((await filas()).length).toBe(93);
  expect((await filas())[0][1]).toBe('2025-09-29 00:00:00');
});

test('CP-388 · roles: el monitorista consulta Jornadas y solo lectura recibe 403', async ({ browser }) => {
  const estados = {};
  for (const rol of ['monitorista', 'solo_lectura']) {
    const c = await browser.newContext();
    const p = await c.newPage();
    await p.goto('/login', { waitUntil: 'networkidle' });
    estados[rol + '_login'] = (await p.request.post('/api/auth/login', { data: { email: A.emails[rol], password: CLAVE } })).status();
    estados[rol] = (await p.request.get(`${RUTA}?desde=2026-01-01&hasta=2026-01-31&equipo=QA-A&gas=CO`)).status();
    if (rol === 'monitorista') {
      await p.goto(`/espacios/${A.codigo}/analisis-datos/jornadas?equipo=QA-C&gas=CO`);
      await expect(p.getByRole('region', { name: 'Registros por jornada' }).locator('tbody tr')).toHaveCount(93, { timeout: 20_000 });
    }
    await c.close();
  }
  anota('EV-CP-388_roles_r3.json', estados);
  expect(estados).toEqual({ monitorista_login: 200, monitorista: 200, solo_lectura_login: 200, solo_lectura: 403 });
});

test('Usabilidad · OBS-224, corrección del rango, teclado y móvil', async () => {
  await abrir('QA-C', 'CO');
  await anteriores().focus();
  await page.keyboard.press('Enter');
  await expect(nav()).toContainText('Periodo 1 de 2');
  const periodo = await nav().innerText();
  const foco = await page.evaluate(() => document.activeElement?.tagName);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(600);
  await nav().scrollIntoViewIfNeeded();
  const caja = await nav().boundingBox();
  const ancho = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  await foto('EV-US_movil_r3.png', false);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await abrir('QA-A', 'CO');
  await desde().fill('2026-01-10T00:00');
  await hasta().fill('2026-01-20T00:00');
  await page.waitForTimeout(1000);
  await hasta().fill('2026-01-05T00:00');
  await page.waitForTimeout(1200);
  const invertido = await page.getByText(/no puede ser posterior|Selecciona fechas|admite de 1 a 93/).allTextContents();
  const cuerpo = await page.getByRole('main').innerText();
  await foto('EV-US_rango_invertido_r3.png');
  // El aviso reemplaza la página: el rango tiene que poder corregirse ahí mismo.
  await hasta().fill('2026-01-31T23:59');
  await expect(seccion()).toBeVisible();
  await expect.poll(conteos).toEqual([1]);
  anota('EV-US_textos_r3.json', { periodo, foco, caja, ancho, invertido, mencionaLimite: /1 a 93 días/.test(cuerpo) });
  expect(invertido.length, 'un solo aviso').toBe(1);
  expect(cuerpo).not.toMatch(/1 a 93 días/);
});
