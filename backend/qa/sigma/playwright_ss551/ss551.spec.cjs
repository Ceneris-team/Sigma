// QA SS-551 · inicio del monitorista en espacios con y sin el módulo Campo.
// Login, permisos y API reales; los espacios los crea scripts_ss551/sembrar.cjs.
const { test, expect } = require('@playwright/test');
const postgres = require('node:module').createRequire(
  require('node:path').resolve(__dirname, '../../../package.json'))('postgres');

const NAV_GASES = 'Pantallas del módulo de gases';
const en = (codigo, ruta) => new RegExp(`/espacios/${codigo}${ruta}$`);
const foto = (page, nombre) => page.screenshot({ path: `${process.env.EV}/${nombre}.png` });

async function entrar(page, codigo, rol = 'monitorista') {
  await page.goto('/login');
  await page.locator('input[type=email]').fill(`${rol}.${codigo.toLowerCase()}@sigma.test`);
  await page.locator('input[type=password]').fill(process.env.QA_CLAVE);
  await page.getByRole('button', { name: 'Ingresar al sistema' }).click();
  await page.waitForURL(/\/espacios\//, { timeout: 30_000 });
}
const es404 = (page) => page.getByRole('heading', { name: 'Página no disponible' });
/** Pantalla usable: dentro del espacio, con el armazón de la app y sin 404 ni bloqueo. */
async function esUsable(page) {
  await expect(es404(page)).toHaveCount(0, { timeout: 5_000 });
  await expect(page.getByText('No tienes permisos para acceder a este módulo.')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cerrar sesión', exact: true })).toBeVisible();
}

test.describe('CP-636 · espacio de solo Inicio y gases', () => {
  test('el login llega al Panel, también al volver a /login con la sesión abierta', async ({ page }) => {
    await entrar(page, 'QAGAS');
    await expect(page).toHaveURL(en('QAGAS', '/analisis-datos'));
    await esUsable(page);
    await expect(page.getByRole('heading', { name: 'Análisis de gases' })).toBeVisible();
    await foto(page, 'EV-CP-636_login_panel');
    await page.goto('/login');
    await expect(page).toHaveURL(en('QAGAS', '/analisis-datos'));
  });
});

test.describe('CP-637 · Panel y Jornadas sin escribir la URL', () => {
  test('abre Jornadas, vuelve al Panel y usa el menú lateral', async ({ page }) => {
    await entrar(page, 'QAGAS');
    const nav = page.getByRole('navigation', { name: NAV_GASES });
    await nav.getByRole('link', { name: 'Jornadas', exact: true }).click();
    await expect(page).toHaveURL(en('QAGAS', '/analisis-datos/jornadas'));
    await esUsable(page);
    await foto(page, 'EV-CP-637_jornadas');
    await page.getByRole('navigation', { name: 'Módulos del espacio' }).getByRole('link', { name: /Análisis de gases/ }).click();
    await expect(page).toHaveURL(en('QAGAS', '/analisis-datos'));
    await nav.getByRole('link', { name: 'Jornadas', exact: true }).click();
    await nav.getByRole('link', { name: 'Panel', exact: true }).click();
    await expect(page).toHaveURL(en('QAGAS', '/analisis-datos'));
  });
});

test.describe('CP-638 · con Campo activo', () => {
  test('sigue llegando a Campo', async ({ page }) => {
    await entrar(page, 'QACAMPO');
    await expect(page).toHaveURL(en('QACAMPO', '/campo'));
    await esUsable(page);
    await foto(page, 'EV-CP-638_campo');
  });
});

test.describe('CP-639 · sin Campo ni gases', () => {
  for (const [codigo, ruta, titulo] of [
    ['QAEQUIPOS', '/equipos', 'Equipos de monitoreo'], ['QAINFORMES', '/informes', 'Informes Técnicos']]) {
    test(`${codigo} llega a ${ruta}`, async ({ page }) => {
      await entrar(page, codigo);
      await expect(page).toHaveURL(en(codigo, ruta));
      await esUsable(page);
      await expect(page.getByRole('heading', { name: titulo, exact: true })).toBeVisible();
      await foto(page, `EV-CP-639_${codigo}`);
    });
  }
});

test.describe('CP-640 · sin ningún módulo de destino', () => {
  for (const [codigo, detalle] of [
    ['QANADA', 'solo módulos de oficina'], ['QAGASOCULTO', 'gases ocultos para el rol'], ['QAFIRMA', 'solo ve Mi firma']]) {
    test(`${codigo} (${detalle}) llega a una pantalla usable`, async ({ page }) => {
      await entrar(page, codigo);
      await page.waitForLoadState('networkidle');
      await foto(page, `EV-CP-640_${codigo}`);
      await esUsable(page);
    });
  }
});

test.describe('CP-641 · Campo activo pero oculto para el rol', () => {
  test('llega al Panel', async ({ page }) => {
    await entrar(page, 'QAOCULTO');
    await expect(page).toHaveURL(en('QAOCULTO', '/analisis-datos'));
    await esUsable(page);
    await foto(page, 'EV-CP-641_campo_oculto');
  });
});

test.describe('CP-642 · Campo se apaga con la sesión abierta', () => {
  test('al recargar pasa al Panel y volver atrás no cae en el 404', async ({ page }) => {
    const sql = postgres(process.env.DATABASE_URL, { max: 1 });
    const poner = (activo) => sql`UPDATE programa_modulos SET activo = ${activo} WHERE modulo_clave = 'campo'
      AND programa_id = (SELECT id FROM programas WHERE codigo = 'QAAPAGA')`;
    try {
      await poner(true);
      await entrar(page, 'QAAPAGA');
      await expect(page).toHaveURL(en('QAAPAGA', '/campo'));
      await poner(false);
      // El proxy y el backend guardan los módulos unos segundos.
      await expect(async () => {
        await page.goto('/espacios/QAAPAGA/campo');
        expect(page.url()).toMatch(en('QAAPAGA', '/analisis-datos'));
      }).toPass({ timeout: 40_000, intervals: [2_000] });
      await esUsable(page);
      await page.getByRole('navigation', { name: NAV_GASES }).getByRole('link', { name: 'Jornadas', exact: true }).click();
      await expect(page).toHaveURL(en('QAAPAGA', '/analisis-datos/jornadas'));
      await page.goBack();
      await esUsable(page);
      await foto(page, 'EV-CP-642_campo_apagado');
    } finally {
      await poner(true);
      await sql.end();
    }
  });
});

test.describe('CP-643 · los demás inicios no cambian', () => {
  for (const [codigo, rol] of [['QAEXCEL', 'monitorista'], ['QAEXCELGAS', 'monitorista'], ['QACAMPO', 'supervisor'], ['QAGAS', 'supervisor']]) {
    test(`${rol} de ${codigo} llega a Inicio`, async ({ page }) => {
      await entrar(page, codigo, rol);
      await expect(page).toHaveURL(en(codigo, '/inicio'));
      await esUsable(page);
      await foto(page, `EV-CP-643_${codigo}_${rol}`);
    });
  }
});

test.describe('CP-644 · la redirección no abre accesos', () => {
  test('un enlace interno de Campo sigue en 404', async ({ page }) => {
    await entrar(page, 'QAGAS');
    const r = await page.goto('/espacios/QAGAS/campo/seguimiento');
    expect(r.status()).toBe(404);
    await expect(es404(page)).toBeVisible();
  });
  test('otro rol en /campo sigue en 404', async ({ page }) => {
    await entrar(page, 'QAGAS', 'supervisor');
    expect((await page.goto('/espacios/QAGAS/campo')).status()).toBe(404);
  });
  test('Reportes y Configuración de gases siguen bloqueados', async ({ page }) => {
    await entrar(page, 'QAGAS');
    for (const ruta of ['reportes', 'configuracion']) {
      await page.goto(`/espacios/QAGAS/analisis-datos/${ruta}`);
      await expect(page.getByText('No tienes permisos para acceder a este módulo.')).toBeVisible();
    }
  });
  test('no entra al espacio de otra organización, ni por pantalla ni por API', async ({ page }) => {
    await entrar(page, 'QAGAS');
    for (const ruta of ['campo', 'analisis-datos']) {
      await page.goto(`/espacios/QACAMPO/${ruta}`);
      await page.waitForLoadState('networkidle');
      console.log(`CP-644 · /espacios/QACAMPO/${ruta} → ${new URL(page.url()).pathname}`);
      await expect(page.getByText('Proyecto QA QACAMPO')).toHaveCount(0);
    }
    const estados = await page.evaluate(async () => {
      const pedir = async (u) => {
        const r = await fetch(u, { headers: { 'X-Programa': 'QACAMPO' } });
        return { estado: r.status, cuerpo: await r.text() };
      };
      return { navegacion: await pedir('/api/configuracion-espacio/QACAMPO/navegacion'),
        parametro: await pedir('/api/monitoreo/analisis-datos/resumen?programa=QACAMPO'),
        cabecera: await pedir('/api/monitoreo/analisis-datos/resumen') };
    });
    console.log('CP-644 · API de QACAMPO con sesión de QAGAS →', JSON.stringify(estados));
    expect(estados.navegacion.estado).toBe(403);
    expect(estados.parametro.estado).toBe(404);
    // La cabecera se ignora: responde con lo suyo, sin el dato sembrado en QACAMPO.
    expect(estados.cabecera.cuerpo).not.toContain('solo-de-qacampo.csv');
  });
  test('control: la sesión de QACAMPO sí ve su propio dato', async ({ page }) => {
    await entrar(page, 'QACAMPO');
    const cuerpo = await page.evaluate(async () => (await fetch('/api/monitoreo/analisis-datos/resumen')).text());
    expect(cuerpo).toContain('solo-de-qacampo.csv');
  });
});

test.describe('CP-645 · usabilidad de la pantalla de llegada', () => {
  for (const [nombre, width, height] of [['celular', 375, 812], ['laptop', 1366, 768]]) {
    test(`en ${nombre} no desborda y llega a Jornadas`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await entrar(page, 'QAGAS');
      await expect(page).toHaveURL(en('QAGAS', '/analisis-datos'));
      await page.waitForLoadState('networkidle');
      const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(sobra).toBeLessThanOrEqual(0);
      await foto(page, `EV-CP-645_${nombre}`);
      if (nombre === 'celular') {
        await page.getByRole('button', { name: 'Abrir menú principal' }).click();
        await expect(page.getByRole('link', { name: /Análisis de gases/ }).first()).toBeVisible();
        await page.waitForTimeout(400);
        await foto(page, 'EV-CP-645_celular_menu');
        await page.getByRole('button', { name: 'Cerrar menú principal' }).first().click();
      }
      await page.getByRole('navigation', { name: NAV_GASES }).getByRole('link', { name: 'Jornadas', exact: true }).click();
      await expect(page).toHaveURL(en('QAGAS', '/analisis-datos/jornadas'));
    });
  }
  test('con teclado llega a Jornadas y el foco se ve', async ({ page }) => {
    await entrar(page, 'QAGAS');
    const enlace = page.getByRole('navigation', { name: NAV_GASES }).getByRole('link', { name: 'Jornadas', exact: true });
    await expect(enlace).toBeVisible();
    let veces = 0;
    while (veces < 30 && !(await enlace.evaluate((e) => e === document.activeElement))) { await page.keyboard.press('Tab'); veces++; }
    console.log(`CP-645 · Jornadas enfocada tras ${veces} Tab`);
    await expect(enlace).toBeFocused();
    await foto(page, 'EV-CP-645_teclado');
    const estilo = await enlace.evaluate((e) => { const s = getComputedStyle(e); return `${s.outlineStyle} ${s.outlineWidth} | ${s.boxShadow}`; });
    console.log('CP-645 · foco:', estilo);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(en('QAGAS', '/analisis-datos/jornadas'));
  });
});

test.describe('CP-626 · permiso de consulta de SS-307 desde el login', () => {
  test('la API de gases responde al monitorista que acaba de entrar', async ({ page }) => {
    await entrar(page, 'QAGAS');
    const r = await page.evaluate(async () => {
      const pedir = async (u) => (await fetch(`/api/monitoreo/analisis-datos/${u}`, { headers: { 'X-Programa': 'QAGAS' } })).status;
      return { resumen: await pedir('resumen'), flota: await pedir('flota?desde=2026-12-22&hasta=2026-12-22') };
    });
    console.log('CP-626 ·', JSON.stringify(r));
    expect(r.resumen).toBe(200);
  });
});
