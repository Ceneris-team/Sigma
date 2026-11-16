// SIG-377 · HU-08: API por HTTP real y pantalla, con la sesión real del login.
// Datos: sembrar.cjs (espacio QA08A); la clave de prueba, de QA_HU08_CLAVE.
import { test, expect } from '@playwright/test';

const CLAVE = process.env.QA_HU08_CLAVE;
const SALIDA = process.env.QA_HU08_SALIDA;
const API = '/api/monitoreo/analisis-datos/jornadas';
const PANEL = '/espacios/QA08A/analisis-datos';
const EMAIL = 'lider.a@qa08.test';

async function entrar(page, destino = PANEL) {
  await page.goto(`/login?next=${encodeURIComponent(destino)}`);
  await page.getByPlaceholder('usuario@sigma.pe').fill(EMAIL);
  await page.locator('input[type="password"]').fill(CLAVE);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 });
  if (!page.url().includes(destino)) await page.goto(destino);
}

const panel = (page) => page.locator('#veredicto-jornadas');
const filas = (page) => panel(page).locator('tbody tr');
const tarjeta = (page) => page.getByRole('region', { name: 'Veredicto de la jornada' });
const abrir = (page, equipo, dia) =>
  panel(page).getByRole('button', { name: `Abrir la jornada de ${equipo} del ${dia}` });
const num = (v) => String(v).replace('.', '[.,]');

async function listaCargada(page) {
  await expect(filas(page).first()).toBeVisible({ timeout: 60_000 });
}

test.describe('CP-169 · el endpoint por HTTP real', () => {
  test('sin sesión responde 401', async ({ request }) => {
    expect((await request.get(API)).status()).toBe(401);
  });

  test('entradas inválidas responden 400 con su mensaje y nunca 500', async ({ page }) => {
    await entrar(page, '/');
    const casos = [
      ['desde=2026-08-31&hasta=2026-10-01', 'La lista de jornadas admite hasta 31 días.'],
      ['desde=2026-02-30&hasta=2026-03-01', 'Selecciona fechas válidas de inicio y fin (YYYY-MM-DD).'],
      ['desde=2026-10-02&hasta=2026-10-01', 'La fecha de fin debe ser igual o posterior al inicio.'],
      ['desde=2026-10-01&desde=2026-10-02', 'desde debe ser un texto.'],
    ];
    for (const [q, mensaje] of casos) {
      const r = await page.request.get(`${API}?${q}`, { headers: { 'X-Programa': 'QA08A' } });
      expect(r.status(), q).toBe(400);
      expect(JSON.stringify(await r.json()), q).toContain(mensaje);
    }
  });

  test('la respuesta del espacio trae las 6 jornadas de la siembra y el rango por defecto', async ({ page }) => {
    await entrar(page, '/');
    const r = await page.request.get(API, { headers: { 'X-Programa': 'QA08A' } });
    expect(r.status()).toBe(200);
    const d = await r.json();
    expect([d.desde, d.hasta]).toEqual(['2026-09-03', '2026-10-03']);
    expect(d.jornadas.map((j) => `${j.fecha} ${j.equipo} ${j.estado}`)).toEqual([
      '2026-10-03 QA-0802 con_alarmas',
      '2026-10-03 QA-0804 no_conforme',
      '2026-10-02 QA-0801 no_conforme',
      '2026-10-02 QA-0803 incompleta',
      '2026-10-01 QA-0801 conforme',
      '2026-10-01 QA-0802 con_alarmas',
    ]);
  });

  test('pedir otro espacio con X-Programa no entrega jornadas ajenas', async ({ page }) => {
    await entrar(page, '/');
    const r = await page.request.get(API, { headers: { 'X-Programa': 'MINSUR' } });
    if (r.status() === 200) {
      const d = await r.json();
      for (const j of d.jornadas) expect(j.equipo).toMatch(/^QA-08/);
    } else {
      expect([403, 404]).toContain(r.status());
    }
  });
});

test.describe('CP-170 · CA-1: la lista muestra los cuatro estados', () => {
  test('6 jornadas, leyenda con los conteos y origen del trabajador', async ({ page }) => {
    await entrar(page);
    await listaCargada(page);
    await expect(filas(page)).toHaveCount(6);
    const leyenda = panel(page).getByRole('list', { name: 'Jornadas por estado' });
    await expect(leyenda.locator('li')).toHaveText(['No conforme2', 'Con alarmas2', 'Incompleta1', 'Conforme1'].map((t) => new RegExp(t.replace(/(\d)$/, '\\s*$1'))));
    const estados = await filas(page).locator('td').last().allInnerTexts().catch(() => []);
    const porFila = [];
    for (let i = 0; i < 6; i++) porFila.push((await filas(page).nth(i).innerText()).replace(/\s+/g, ' '));
    expect(porFila[0]).toMatch(/QA-0802 .*Luis Rojas según el export .*Con alarmas ?1 alarma/);
    expect(porFila[1]).toMatch(/QA-0804 .*Marta Quispe según el export .*No conforme/);
    expect(porFila[2]).toMatch(/QA-0801 .*Ana Torres .*No conforme/);
    expect(porFila[2]).not.toContain('según el export');
    expect(porFila[3]).toMatch(/QA-0803 .*Carlos Díaz según el export .*Incompleta ?H₂S/);
    expect(porFila[4]).toMatch(/QA-0801 .*Ana Torres .*Conforme/);
    expect(porFila[5]).toMatch(/QA-0802 .*Luis Rojas según el export .*Con alarmas ?1 alarma/);
    expect(estados).toBeDefined();
    await panel(page).screenshot({ path: `${SALIDA}/EV-CP-170_lista-cuatro-estados.png` });
  });
});

test.describe('CP-171 · CA-2: tarjeta de veredicto con gas crítico, valor y frase', () => {
  const casos = [
    {
      equipo: 'QA-0801', dia: '01 oct. 2026', estado: 'Conforme', gas: 'H₂S',
      valor: `${num(3.4)} ppm frente a 10 ppm \\(punto de ajuste\\)`,
      frase: `Todos los gases quedaron dentro de límite\\. El más cercano fue H₂S: ${num(3.4)} ppm, el 34 % de su punto de ajuste de 10 ppm\\.`,
      archivo: 'conforme',
    },
    {
      equipo: 'QA-0802', dia: '01 oct. 2026', estado: 'Con alarmas', gas: 'H₂S',
      valor: `${num(12.5)} ppm frente a 10 ppm \\(punto de ajuste\\)`,
      frase: `H₂S llegó a ${num(12.5)} ppm a las 09:00, sobre el punto de ajuste de 10 ppm\\. 1 alarma en la jornada, ninguna de evacuación\\.`,
      archivo: 'con-alarmas-h2s',
    },
    {
      equipo: 'QA-0801', dia: '02 oct. 2026', estado: 'No conforme', gas: 'H₂S',
      valor: `${num(17.8)} ppm frente a 15 ppm \\(nivel de evacuación\\)`,
      frase: `H₂S llegó a ${num(17.8)} ppm a las 08:45, más allá del nivel de evacuación de 15 ppm: la jornada no es conforme\\. Hubo 2 alarmas en la jornada, 1 de evacuación\\.`,
      archivo: 'no-conforme-evacuacion',
    },
    {
      equipo: 'QA-0803', dia: '02 oct. 2026', estado: 'Incompleta', gas: 'H₂S',
      valor: `${num(0.5)} ppm frente a 10 ppm \\(punto de ajuste\\)`,
      frase: `Sin alarmas, pero la medición de H₂S no alcanza para decidir: hace falta al menos una hora medida\\. Lo más cerca de un límite fue H₂S, con ${num(0.5)} ppm frente a 10 ppm \\(punto de ajuste\\)\\.`,
      archivo: 'incompleta',
    },
    {
      equipo: 'QA-0802', dia: '03 oct. 2026', estado: 'Con alarmas', gas: 'O₂',
      valor: `${num(19.3)} %vol frente a ${num(19.5)} %vol \\(límite inferior\\)`,
      frase: `O₂ bajó a ${num(19.3)} %vol a las 08:30, por debajo del límite inferior de ${num(19.5)} %vol\\. 1 alarma en la jornada, ninguna de evacuación\\.`,
      archivo: 'con-alarmas-o2',
    },
    {
      equipo: 'QA-0804', dia: '03 oct. 2026', estado: 'No conforme', gas: 'H₂S',
      valor: `6 ppm frente a 5 ppm \\(límite TWA ajustado a la jornada\\)`,
      frase: `El TWA de H₂S fue 6 ppm, por encima de su límite de 5 ppm ajustado a la jornada: hubo sobreexposición y la jornada no es conforme\\. Ninguna lectura hizo saltar la alarma\\.`,
      archivo: 'no-conforme-twa',
    },
  ];

  for (const c of casos) {
    test(`${c.equipo} ${c.dia}: ${c.estado}, ${c.gas}`, async ({ page }) => {
      await entrar(page);
      await listaCargada(page);
      await expect(page.getByText('Elige una jornada para ver su veredicto')).toBeVisible();
      await abrir(page, c.equipo, c.dia).click();
      const t = tarjeta(page);
      await expect(t).toBeVisible();
      await expect(t.locator('span.text-lg')).toHaveText(c.estado);
      await expect(t.locator('dt:has-text("Gas crítico") + dd')).toHaveText(c.gas);
      await expect(t.locator('dt:has-text("Valor frente al límite") + dd')).toHaveText(new RegExp(c.valor));
      await expect(t.locator('p').last()).toHaveText(new RegExp(`^\\s*Asistente: ${c.frase}\\s*$`));
      await t.screenshot({ path: `${SALIDA}/EV-CP-171_tarjeta-${c.archivo}.png` });
    });
  }

  test('la frase no llama a la IA: no hay peticiones al asistente al elegir jornadas', async ({ page }) => {
    const llamadas = [];
    // POST /asistente sin soloCache y /asistente/chat llaman a la IA. GET /asistente/estado
    // (cuota) y POST /asistente con soloCache=true (lee el análisis guardado del detalle) no.
    const guardado = [];
    page.on('request', (r) => {
      if (r.method() !== 'POST' || !/\/api\/monitoreo\/analisis-datos\/asistente/.test(r.url())) return;
      const cuerpo = r.postDataJSON() ?? {};
      (cuerpo.soloCache === true ? guardado : llamadas).push(`${r.url()} ${JSON.stringify(cuerpo)}`);
    });
    await entrar(page);
    await listaCargada(page);
    for (const [e, d] of [['QA-0801', '01 oct. 2026'], ['QA-0804', '03 oct. 2026'], ['QA-0803', '02 oct. 2026']]) {
      await abrir(page, e, d).click();
      await expect(tarjeta(page)).toBeVisible();
    }
    test.info().annotations.push({ type: 'lecturas de análisis guardado (soloCache)', description: String(guardado.length) });
    expect(llamadas).toEqual([]);
  });
});

test.describe('CP-172 · CA-3: elegir una jornada abre su detalle', () => {
  test('equipo, gas crítico y día quedan aplicados y la página baja al detalle', async ({ page }) => {
    await entrar(page);
    await listaCargada(page);
    const boton = abrir(page, 'QA-0804', '03 oct. 2026');
    await boton.click();
    await expect(boton).toHaveAttribute('aria-current', 'true');
    await expect.poll(() => new URL(page.url()).searchParams.get('equipo')).toBe('QA-0804');
    const q = new URL(page.url()).searchParams;
    expect(q.get('gas')).toBe('H2S');
    expect(q.get('desde')).toMatch(/^2026-10-03/);
    expect(q.get('hasta')).toMatch(/^2026-10-03/);
    await expect(page.locator('#detalle-jornada')).toBeInViewport({ timeout: 10_000 });
    await page.screenshot({ path: `${SALIDA}/EV-CP-172_detalle-abierto.png` });
  });

  test('clic en la fila (no en el botón) también abre la jornada', async ({ page }) => {
    await entrar(page);
    await listaCargada(page);
    await filas(page).nth(3).locator('td').first().click();
    await expect.poll(() => new URL(page.url()).searchParams.get('equipo')).toBe('QA-0803');
    await expect(tarjeta(page)).toContainText('Incompleta');
  });

  test('recargar con la jornada en la URL vuelve a mostrar su veredicto', async ({ page }) => {
    await entrar(page);
    await listaCargada(page);
    await abrir(page, 'QA-0802', '03 oct. 2026').click();
    await expect.poll(() => new URL(page.url()).searchParams.get('equipo')).toBe('QA-0802');
    await page.reload();
    await listaCargada(page);
    await expect(tarjeta(page)).toContainText('O₂');
  });
});

test.describe('CP-173 · el KPI de TWA coincide con el veredicto', () => {
  test('QA-0804 03/10: el KPI muestra 6 ppm en rojo, como la tarjeta', async ({ page }) => {
    await entrar(page);
    await listaCargada(page);
    await abrir(page, 'QA-0804', '03 oct. 2026').click();
    const kpi = page.locator('p', { hasText: /^TWA/ }).first().locator('..');
    await expect(kpi).toBeVisible({ timeout: 30_000 });
    const valor = kpi.locator('p.text-2xl');
    await expect(valor).toContainText(/^6/);
    await expect(valor).toHaveClass(/text-red-600/);
    await kpi.screenshot({ path: `${SALIDA}/EV-CP-173_kpi-twa.png` });
  });
});

test.describe('CP-174 · CA-4: filtros por fecha, equipo y trabajador', () => {
  test('cada filtro reduce la lista y las opciones no se vacían', async ({ page }) => {
    await entrar(page);
    await listaCargada(page);
    const form = page.getByRole('form', { name: 'Filtrar jornadas' });
    const equipo = form.getByLabel('Equipo');
    const trabajador = form.getByLabel('Trabajador');
    await expect(form.getByLabel('Desde')).toHaveValue('2026-09-03');
    await expect(form.getByLabel('Hasta')).toHaveValue('2026-10-03');

    await equipo.selectOption('QA-0801');
    await expect(filas(page)).toHaveCount(2);
    await expect(equipo.locator('option')).toHaveText(['Todos', 'QA-0801', 'QA-0802', 'QA-0803', 'QA-0804']);

    await equipo.selectOption('');
    await trabajador.selectOption('Luis Rojas');
    await expect(filas(page)).toHaveCount(2);
    await expect(trabajador.locator('option')).toHaveText(['Todos', 'Ana Torres', 'Carlos Díaz', 'Luis Rojas', 'Marta Quispe']);

    await equipo.selectOption('QA-0801');
    await expect(page.getByText('Ninguna jornada coincide con los filtros elegidos.')).toBeVisible();
    await panel(page).screenshot({ path: `${SALIDA}/EV-CP-174_sin-coincidencias.png` });

    await form.getByRole('button', { name: 'Quitar filtros' }).click();
    await expect(filas(page)).toHaveCount(6);
    await expect(form.getByRole('button', { name: 'Quitar filtros' })).toBeDisabled();

    await form.getByLabel('Desde').fill('2026-10-02');
    await form.getByLabel('Hasta').fill('2026-10-02');
    await expect(filas(page)).toHaveCount(2);
    await expect(panel(page)).toContainText('02 oct. 2026 – 02 oct. 2026');
    await panel(page).screenshot({ path: `${SALIDA}/EV-CP-174_filtro-fecha.png` });
  });

  test('un rango de más de 31 días muestra el error del backend, no un 500', async ({ page }) => {
    await entrar(page);
    await listaCargada(page);
    const form = page.getByRole('form', { name: 'Filtrar jornadas' });
    await form.getByLabel('Desde').fill('2026-08-01');
    await expect(panel(page)).toContainText('La lista de jornadas admite hasta 31 días.');
    await panel(page).screenshot({ path: `${SALIDA}/EV-CP-174_rango-31-dias.png` });
  });
});
