import { expect, test, type Browser, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';

// SIG-373 · HU-07: detalle de jornada por pestañas contra la pantalla real de SIGMA local.
// Detector sintético QA-EQ-008 (H2S, O2, SO2) del 30/10/2026 cargado con datos.sql.
const WEB = 'http://localhost:3002';
const PAGINA = `${WEB}/espacios/MINSUR/analisis-datos`;
const OUT = __dirname + '/out';
const CLAVE = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8').match(/const password = '([^']+)'/)![1];
const PESTANAS = [['resumen', 'Resumen'], ['graficos', 'Gráficos'], ['alarmas', 'Alarmas por rango'], ['registro', 'Registro de la jornada']] as const;
const FILTROS = { equipo: 'QA-EQ-008', gas: 'O2', desde: '2026-10-30T08:00', hasta: '2026-10-30T12:00' };
const evidencia: Record<string, unknown> = {};
async function foto(p: Page, n: string) {
  // Encuadra desde los filtros para que se vean la barra, las pestañas y el panel activo.
  await p.getByRole('combobox', { name: 'Equipo', exact: true }).evaluate((e) => e.scrollIntoView({ block: 'start' }));
  await p.evaluate(() => window.scrollBy(0, -40));
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${OUT}/${n}.png` });
}

let ip = 70;
async function entrar(browser: Browser, email: string) {
  ip += 1;
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, extraHTTPHeaders: { 'X-Forwarded-For': `203.0.113.${ip}` } });
  const page = await ctx.newPage();
  await page.goto(`${WEB}/login`);
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(CLAVE);
  await page.getByRole('button', { name: /Ingresar al sistema/ }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 });
  return page;
}
const lista = (p: Page) => p.getByRole('tablist', { name: 'Detalle de la jornada' });
const tab = (p: Page, nombre: string) => lista(p).getByRole('tab', { name: nombre, exact: true });
const panel = (p: Page, id: string) => p.locator(`#jornada-panel-${id}`);
const selEquipo = (p: Page) => p.getByRole('combobox', { name: 'Equipo', exact: true });
const selGas = (p: Page) => p.getByRole('combobox', { name: 'Gas', exact: true });
const inDesde = (p: Page) => p.getByLabel('Desde', { exact: true });
const inHasta = (p: Page) => p.getByLabel('Hasta', { exact: true });
const paramsDe = (url: string) => Object.fromEntries(new URL(url).searchParams);
const params = (p: Page) => paramsDe(p.url());
async function filtrosEnPantalla(p: Page) {
  return { equipo: await selEquipo(p).inputValue(), gas: await selGas(p).inputValue(), desde: await inDesde(p).inputValue(), hasta: await inHasta(p).inputValue() };
}
async function esperarCarga(p: Page) {
  await expect(lista(p)).toBeVisible({ timeout: 60_000 });
  await expect(panel(p, 'resumen')).toBeAttached({ timeout: 60_000 });
}

test.describe.configure({ mode: 'serial' });
test.afterAll(() => writeFileSync(`${OUT}/EV-HU07_resultados.json`, JSON.stringify(evidencia, null, 2)));

let urlCompartida = '';

test('CA1 y CA2: cuatro pestañas y un solo panel visible a la vez', async ({ browser }) => {
  const page = await entrar(browser, 'minsur.higienista@local.test');
  await page.goto(`${PAGINA}?equipo=${FILTROS.equipo}`);
  await esperarCarga(page);
  const nombres = (await lista(page).getByRole('tab').allInnerTexts()).map((n) => n.trim());
  evidencia.pestanas = nombres;
  expect(nombres).toEqual(PESTANAS.map(([, n]) => n));
  await expect(tab(page, 'Resumen')).toHaveAttribute('aria-selected', 'true');
  evidencia.pestanaPorDefecto = 'resumen';

  const visibles: Record<string, string[]> = {};
  for (const [i, [id, nombre]] of PESTANAS.entries()) {
    await tab(page, nombre).click();
    await expect(tab(page, nombre)).toHaveAttribute('aria-selected', 'true');
    await expect(panel(page, id)).toBeVisible();
    visibles[id] = [];
    for (const [otro] of PESTANAS) if (await panel(page, otro).isVisible()) visibles[id].push(otro);
    expect(visibles[id]).toEqual([id]);
    await page.waitForTimeout(1500);
    await foto(page, `EV-HU07-0${i + 1}_${id}`);
  }
  evidencia.panelesVisiblesPorPestana = visibles;
  // CA2: en Alarmas por rango no aparece el registro y viceversa.
  await tab(page, 'Alarmas por rango').click();
  await expect(panel(page, 'alarmas').getByText(/alarmas por rango/i).first()).toBeVisible();
  await expect(panel(page, 'registro')).toBeHidden();
  await tab(page, 'Registro de la jornada').click();
  await expect(panel(page, 'registro').getByText(/registro de la jornada/i).first()).toBeVisible();
  await expect(panel(page, 'alarmas')).toBeHidden();
  await page.context().close();
});

test('CA3: los filtros de equipo, gas y fecha se conservan al cambiar de pestaña, al recargar y al volver atrás', async ({ browser }) => {
  const page = await entrar(browser, 'minsur.higienista@local.test');
  await page.goto(PAGINA);
  await esperarCarga(page);
  await selEquipo(page).selectOption(FILTROS.equipo);
  await expect(selGas(page).locator('option')).toHaveCount(3, { timeout: 30_000 });
  evidencia.gasesDelEquipo = (await selGas(page).locator('option').allInnerTexts()).map((t) => t.trim());
  await selGas(page).selectOption(FILTROS.gas);
  await inDesde(page).fill(FILTROS.desde);
  await inHasta(page).fill(FILTROS.hasta);
  await page.waitForTimeout(1500);

  const recorrido: Record<string, unknown>[] = [];
  for (const [id, nombre] of [PESTANAS[1], PESTANAS[2], PESTANAS[3], PESTANAS[0], PESTANAS[2]]) {
    await tab(page, nombre).click();
    await expect(panel(page, id)).toBeVisible();
    await page.waitForTimeout(800);
    const pantalla = await filtrosEnPantalla(page);
    const url = params(page);
    recorrido.push({ pestana: id, pantalla, url });
    expect(pantalla).toEqual(FILTROS);
    expect(url).toMatchObject({ ...FILTROS, tab: id });
  }
  evidencia.recorridoConFiltros = recorrido;
  // El contenido de cada panel corresponde al gas filtrado (O2).
  const textos: Record<string, string> = {};
  for (const [id, nombre] of PESTANAS) {
    await tab(page, nombre).click();
    await page.waitForTimeout(1000);
    textos[id] = (await panel(page, id).innerText()).replace(/\s+/g, ' ').slice(0, 400);
  }
  evidencia.extractoPorPanel = textos;
  await tab(page, 'Alarmas por rango').click();
  await foto(page, 'EV-HU07-05_filtros-en-alarmas');

  // Recargar conserva pestaña y filtros.
  await tab(page, 'Registro de la jornada').click();
  await page.reload();
  await esperarCarga(page);
  await expect(tab(page, 'Registro de la jornada')).toHaveAttribute('aria-selected', 'true');
  await expect(selGas(page)).toHaveValue(FILTROS.gas, { timeout: 30_000 });
  evidencia.trasRecargar = { pestana: 'registro', pantalla: await filtrosEnPantalla(page) };
  expect(await filtrosEnPantalla(page)).toEqual(FILTROS);

  // Atrás vuelve a la pestaña anterior con los mismos filtros.
  await page.goBack();
  await expect(tab(page, 'Alarmas por rango')).toHaveAttribute('aria-selected', 'true');
  await page.waitForTimeout(800);
  evidencia.trasAtras = { url: params(page), pantalla: await filtrosEnPantalla(page) };
  expect(await filtrosEnPantalla(page)).toEqual(FILTROS);

  // Cambiar el gas dentro de una pestaña no la cambia.
  await selGas(page).selectOption('H2S');
  await page.waitForTimeout(800);
  evidencia.cambiarGasEnAlarmas = params(page);
  expect(params(page)).toMatchObject({ tab: 'alarmas', gas: 'H2S' });
  await expect(panel(page, 'alarmas')).toBeVisible();
  await selGas(page).selectOption(FILTROS.gas);
  await tab(page, 'Registro de la jornada').click();
  await page.waitForTimeout(800);
  urlCompartida = page.url();
  await page.context().close();
});

test('CA4: la URL refleja la pestaña y se puede compartir', async ({ browser }) => {
  evidencia.urlCompartida = urlCompartida.replace(WEB, '');
  expect(paramsDe(urlCompartida)).toMatchObject({ ...FILTROS, tab: 'registro' });
  // Otro usuario abre el enlace en otro navegador.
  const mario = await entrar(browser, 'minsur.admin@local.test');
  await mario.goto(urlCompartida);
  await esperarCarga(mario);
  await expect(tab(mario, 'Registro de la jornada')).toHaveAttribute('aria-selected', 'true');
  await expect(panel(mario, 'registro')).toBeVisible();
  await expect(selGas(mario)).toHaveValue(FILTROS.gas, { timeout: 30_000 });
  evidencia.enlaceAbiertoPorOtroUsuario = { pestana: 'registro', pantalla: await filtrosEnPantalla(mario) };
  expect(await filtrosEnPantalla(mario)).toEqual(FILTROS);
  await mario.waitForTimeout(1500);
  await foto(mario, 'EV-HU07-06_enlace-compartido');

  // Cada pestaña tiene su propia URL.
  const directas: Record<string, string> = {};
  for (const [id, nombre] of PESTANAS) {
    await mario.goto(`${PAGINA}?equipo=${FILTROS.equipo}&gas=${FILTROS.gas}&tab=${id}`);
    await esperarCarga(mario);
    await expect(tab(mario, nombre)).toHaveAttribute('aria-selected', 'true');
    await expect(panel(mario, id)).toBeVisible();
    directas[id] = 'abre la pestaña';
  }
  evidencia.urlDirectaPorPestana = directas;
  // Valor desconocido → Resumen.
  await mario.goto(`${PAGINA}?equipo=${FILTROS.equipo}&tab=xyz`);
  await esperarCarga(mario);
  await expect(tab(mario, 'Resumen')).toHaveAttribute('aria-selected', 'true');
  evidencia.tabDesconocida = 'muestra Resumen';
  // Teclado: flecha derecha, Fin y la vuelta al inicio mueven la pestaña y la URL.
  await tab(mario, 'Resumen').focus();
  await mario.keyboard.press('ArrowRight');
  await expect(tab(mario, 'Gráficos')).toHaveAttribute('aria-selected', 'true');
  const tecla1 = params(mario).tab;
  await mario.keyboard.press('End');
  await expect(tab(mario, 'Registro de la jornada')).toHaveAttribute('aria-selected', 'true');
  const tecla2 = params(mario).tab;
  await mario.keyboard.press('ArrowRight');
  await expect(tab(mario, 'Resumen')).toHaveAttribute('aria-selected', 'true');
  const tecla3 = params(mario).tab;
  evidencia.teclado = { flechaDerecha: tecla1, fin: tecla2, flechaDesdeUltima: tecla3 };
  expect([tecla1, tecla2, tecla3]).toEqual(['graficos', 'registro', 'resumen']);
  await mario.context().close();
});
