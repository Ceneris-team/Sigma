// QA SS-307 / SS-308 · ronda 1 sobre develop 5b031c03
// CP-604 a CP-612 (menú lateral en móvil) y CP-615, CP-616, CP-619, CP-625.
import { test, expect } from '@playwright/test';

const PASS = 'MinsurLocal!2026';
const ESPACIO = 'MINSUR';
const PANEL = `/espacios/${ESPACIO}/analisis-datos`;
const JORNADAS = `${PANEL}/jornadas`;
const EQUIPO = 'QA-SS307-AVISOS';
const MOVIL = { width: 375, height: 812 };
const ESCRITORIO = { width: 1440, height: 900 };
const CUENTAS = {
  supervisor: 'minsur.higienista@local.test',
  monitorista: 'minsur.monitorista@local.test',
};

async function entrar(page, email) {
  await page.goto('/login');
  await page.getByPlaceholder('usuario@sigma.pe').fill(email);
  await page.getByPlaceholder('••••••••').fill(PASS);
  await page.getByRole('button', { name: /Ingresar al sistema/i }).click();
  await page.waitForURL(/\/espacios\//, { timeout: 45_000 });
}

/**
 * Ancho del documento contra el de la ventana: el desborde del ticket.
 * `culpables` deja fuera lo que vive dentro de un contenedor que se desplaza
 * a lo ancho a propósito (tablas con overflow-x), porque eso no desborda la
 * página: lo que el CA prohíbe es que se mueva el documento entero.
 */
async function desborde(page) {
  return page.evaluate(() => {
    const d = document.documentElement;
    const enContenedorConScroll = (el) => {
      let p = el.parentElement;
      while (p) {
        const s = getComputedStyle(p);
        if (s.overflowX === 'auto' || s.overflowX === 'scroll' || s.overflowX === 'hidden') return true;
        p = p.parentElement;
      }
      return false;
    };
    const fuera = [...document.querySelectorAll('body *')]
      .filter((el) => el.getBoundingClientRect().right > d.clientWidth + 1);
    return {
      scrollWidth: d.scrollWidth,
      clientWidth: d.clientWidth,
      bodyScrollWidth: document.body.scrollWidth,
      fueraDeLaPantalla: fuera.length,
      enScrollPropio: fuera.filter(enContenedorConScroll).length,
      culpables: fuera
        .filter((el) => !enContenedorConScroll(el))
        .slice(0, 6)
        .map((el) => `${el.tagName.toLowerCase()}.${(el.className || '').toString().split(' ').slice(0, 3).join('.')} → ${Math.round(el.getBoundingClientRect().right)}px`),
    };
  });
}

async function abrirPanel(page, { equipo = EQUIPO } = {}) {
  await page.goto(`${PANEL}?equipo=${equipo}&gas=CO&desde=2026-12-22&hasta=2026-12-22`);
  await expect(page.getByRole('heading', { name: /Análisis de gases/i }).first())
    .toBeVisible({ timeout: 45_000 });
  await page.waitForLoadState('networkidle');
}

test.describe('SS-308 · CP-604 · el Panel no desborda a 375 px', () => {
  test('a 375 px el documento mide lo mismo que la pantalla', async ({ page }) => {
    await page.setViewportSize(MOVIL);
    await entrar(page, CUENTAS.supervisor);
    await abrirPanel(page);
    const medida = await desborde(page);
    console.log('CP-604 ·', JSON.stringify(medida));
    await page.screenshot({ path: `${process.env.QA_SS307_SALIDA}/EV-CP-604_panel_375.png`, fullPage: true });
    expect(medida.culpables).toEqual([]);
    expect(medida.scrollWidth).toBeLessThanOrEqual(medida.clientWidth);
  });
});

test.describe('SS-308 · CP-605 · Jornadas no desborda a 375 px', () => {
  test('a 375 px Jornadas y el detalle de la jornada caben', async ({ page }) => {
    await page.setViewportSize(MOVIL);
    await entrar(page, CUENTAS.supervisor);
    await page.goto(`${JORNADAS}?equipo=${EQUIPO}&gas=CO&desde=2026-12-22&hasta=2026-12-22`);
    await page.waitForLoadState('networkidle');
    const medida = await desborde(page);
    console.log('CP-605 ·', JSON.stringify(medida));
    await page.screenshot({ path: `${process.env.QA_SS307_SALIDA}/EV-CP-605_jornadas_375.png`, fullPage: true });
    expect(medida.culpables).toEqual([]);
    expect(medida.scrollWidth).toBeLessThanOrEqual(medida.clientWidth);
  });
});

test.describe('SS-308 · CP-606 · el menú se abre y se cierra con un botón', () => {
  test('el botón de la cabecera abre el menú; el aspa y Escape lo cierran', async ({ page }) => {
    await page.setViewportSize(MOVIL);
    await entrar(page, CUENTAS.supervisor);
    await abrirPanel(page);
    const abrir = page.getByRole('button', { name: 'Abrir menú principal' });
    await expect(abrir).toBeVisible();
    await abrir.click();
    const menu = page.locator('#menu-espacio-movil');
    await expect(menu).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Módulos del espacio' })).toBeVisible();
    await page.screenshot({ path: `${process.env.QA_SS307_SALIDA}/EV-CP-606_menu_abierto_375.png` });
    await page.getByRole('button', { name: 'Cerrar menú principal' }).click();
    await expect(menu).toBeHidden();
    await abrir.click();
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
  });
});

test.describe('SS-308 · CP-607 · al navegar, el menú se cierra solo', () => {
  test('elegir otro módulo desde el menú lo cierra', async ({ page }) => {
    await page.setViewportSize(MOVIL);
    await entrar(page, CUENTAS.supervisor);
    await abrirPanel(page);
    await page.getByRole('button', { name: 'Abrir menú principal' }).click();
    const menu = page.locator('#menu-espacio-movil');
    await expect(menu).toBeVisible();
    const enlaces = menu.getByRole('link');
    const total = await enlaces.count();
    console.log('CP-607 · enlaces en el menú:', total);
    expect(total).toBeGreaterThan(0);
    await enlaces.first().click();
    await expect(menu).toBeHidden({ timeout: 20_000 });
  });
});

test.describe('SS-308 · CP-608 · accesibilidad del menú', () => {
  test('aria-expanded, aria-controls y el foco dentro del diálogo', async ({ page }) => {
    await page.setViewportSize(MOVIL);
    await entrar(page, CUENTAS.supervisor);
    await abrirPanel(page);
    const abrir = page.getByRole('button', { name: 'Abrir menú principal' });
    await expect(abrir).toHaveAttribute('aria-expanded', 'false');
    await expect(abrir).toHaveAttribute('aria-controls', 'menu-espacio-movil');
    await expect(abrir).toHaveAttribute('aria-haspopup', 'dialog');
    await abrir.click();
    await expect(abrir).toHaveAttribute('aria-expanded', 'true');
    const dentro = await page.evaluate(() => {
      const d = document.getElementById('menu-espacio-movil');
      return { modal: d?.matches(':modal') ?? false, foco: d?.contains(document.activeElement) ?? false };
    });
    console.log('CP-608 ·', JSON.stringify(dentro));
    expect(dentro.modal).toBe(true);
    expect(dentro.foco).toBe(true);
  });
});

test.describe('SS-308 · CP-609 y CP-610 · los avisos se leen completos', () => {
  test('cobertura y cadencia caben enteros a 375 px', async ({ page }) => {
    await page.setViewportSize(MOVIL);
    await entrar(page, CUENTAS.supervisor);
    await abrirPanel(page);
    const cobertura = page.getByText(/Cobertura insuficiente: se midieron/i).first();
    const cadencia = page.getByText(/Cadencia insuficiente: una lectura cada/i).first();
    await expect(cobertura).toBeVisible();
    await expect(cadencia).toBeVisible();
    const medidas = await page.evaluate(() => {
      const textos = [...document.querySelectorAll('body *')]
        .filter((el) => /Cobertura insuficiente: se midieron|Cadencia insuficiente: una lectura cada/.test(el.textContent ?? '')
          && el.children.length === 0);
      return textos.map((el) => {
        const r = el.getBoundingClientRect();
        return {
          texto: (el.textContent ?? '').slice(0, 40),
          recortadoH: el.scrollWidth > el.clientWidth + 1,
          recortadoV: el.scrollHeight > el.clientHeight + 1,
          dentro: r.right <= document.documentElement.clientWidth + 1 && r.left >= -1,
          largo: (el.textContent ?? '').length,
        };
      });
    });
    console.log('CP-609/610 ·', JSON.stringify(medidas, null, 1));
    await page.screenshot({ path: `${process.env.QA_SS307_SALIDA}/EV-CP-609_avisos_375.png`, fullPage: true });
    expect(medidas.length).toBeGreaterThanOrEqual(2);
    for (const m of medidas) {
      expect(m.recortadoH, `recorte horizontal en «${m.texto}»`).toBe(false);
      expect(m.recortadoV, `recorte vertical en «${m.texto}»`).toBe(false);
      expect(m.dentro, `«${m.texto}» se sale de la pantalla`).toBe(true);
    }
  });
});

test.describe('SS-308 · CP-611 · en escritorio el menú no cambia', () => {
  test('a 1440 px la barra fija mide 250 px y el contenido deja ese margen', async ({ page }) => {
    await page.setViewportSize(ESCRITORIO);
    await entrar(page, CUENTAS.supervisor);
    await abrirPanel(page);
    const medida = await page.evaluate(() => {
      const aside = document.querySelector('aside');
      const r = aside?.getBoundingClientRect();
      const contenido = aside?.nextElementSibling?.nextElementSibling;
      return {
        ancho: r ? Math.round(r.width) : null,
        izquierda: r ? Math.round(r.left) : null,
        posicion: aside ? getComputedStyle(aside).position : null,
        margenContenido: contenido ? getComputedStyle(contenido).marginLeft : null,
        hamburguesaVisible: !!document.querySelector('[aria-label="Abrir menú principal"]')
          && getComputedStyle(document.querySelector('[aria-label="Abrir menú principal"]')).display !== 'none',
      };
    });
    console.log('CP-611 ·', JSON.stringify(medida));
    await page.screenshot({ path: `${process.env.QA_SS307_SALIDA}/EV-CP-611_panel_1440.png` });
    expect(medida.ancho).toBe(250);
    expect(medida.izquierda).toBe(0);
    expect(medida.posicion).toBe('fixed');
    expect(medida.margenContenido).toBe('250px');
    expect(medida.hamburguesaVisible).toBe(false);
    const d = await desborde(page);
    expect(d.scrollWidth).toBeLessThanOrEqual(d.clientWidth);
  });
});

test.describe('SS-308 · CP-612 · al pasar a escritorio el menú se cierra', () => {
  test('de 375 a 1440 px con el menú abierto', async ({ page }) => {
    await page.setViewportSize(MOVIL);
    await entrar(page, CUENTAS.supervisor);
    await abrirPanel(page);
    await page.getByRole('button', { name: 'Abrir menú principal' }).click();
    await expect(page.locator('#menu-espacio-movil')).toBeVisible();
    await page.setViewportSize(ESCRITORIO);
    await expect(page.locator('#menu-espacio-movil')).toBeHidden({ timeout: 10_000 });
    const aside = await page.evaluate(() => Math.round(document.querySelector('aside').getBoundingClientRect().width));
    expect(aside).toBe(250);
  });
});

test.describe('SS-307 · CP-615 y CP-616 · el monitorista ve Panel y Jornadas', () => {
  test('entra al módulo y lee los mismos avisos', async ({ page }) => {
    await page.setViewportSize(MOVIL);
    await entrar(page, CUENTAS.monitorista);
    await abrirPanel(page);
    await expect(page.getByText(/Cobertura insuficiente: se midieron/i).first()).toBeVisible();
    await expect(page.getByText(/Cadencia insuficiente: una lectura cada/i).first()).toBeVisible();
    await page.screenshot({ path: `${process.env.QA_SS307_SALIDA}/EV-CP-615_panel_monitorista_375.png`, fullPage: true });
    const medida = await desborde(page);
    console.log('CP-615 ·', JSON.stringify(medida));
    expect(medida.culpables).toEqual([]);
    // CP-616 · el módulo aparece en su menú
    await page.getByRole('button', { name: 'Abrir menú principal' }).click();
    const menu = page.locator('#menu-espacio-movil');
    const textoMenu = await menu.innerText();
    console.log('CP-616 · menú del monitorista:', JSON.stringify(textoMenu));
    expect(textoMenu).toMatch(/gases/i);
    await page.keyboard.press('Escape');
    // Jornadas
    await page.goto(`${JORNADAS}?equipo=${EQUIPO}&gas=CO&desde=2026-12-22&hasta=2026-12-22`);
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: `${process.env.QA_SS307_SALIDA}/EV-CP-615_jornadas_monitorista_375.png`, fullPage: true });
    await expect(page.getByText(/No se pudo habilitar el análisis de gases/i)).toHaveCount(0);
  });
});

test.describe('SS-307 · CP-619 · el monitorista no ve lo que no puede tocar', () => {
  test('solo Panel, Jornadas e Importar; configuración bloqueada', async ({ page }) => {
    await page.setViewportSize(ESCRITORIO);
    await entrar(page, CUENTAS.monitorista);
    await abrirPanel(page);
    const pestanas = await page.getByRole('navigation', { name: 'Pantallas del módulo de gases' })
      .getByRole('link').allInnerTexts();
    console.log('CP-619 · pestañas del monitorista:', JSON.stringify(pestanas));
    expect(pestanas.join('|')).toMatch(/Panel/i);
    expect(pestanas.join('|')).toMatch(/Jornadas/i);
    expect(pestanas.join('|')).not.toMatch(/Configuraci/i);
    expect(pestanas.join('|')).not.toMatch(/Detectores/i);
    expect(pestanas.join('|')).not.toMatch(/Flota/i);
    // la URL de configuración, escrita a mano, no se abre
    await page.goto(`${PANEL}/configuracion`);
    await expect(page.getByText(/permiso de consulta permite abrir Panel y Jornadas|No se pudo habilitar|No tienes permisos para acceder a este módulo/i).first())
      .toBeVisible({ timeout: 30_000 });
    await page.screenshot({ path: `${process.env.QA_SS307_SALIDA}/EV-CP-619_configuracion_bloqueada.png` });
  });
});

test.describe('SS-308 · CP-625 · otros módulos del shell a 375 px', () => {
  test('Inicio del supervisor tampoco desborda', async ({ page }) => {
    await page.setViewportSize(MOVIL);
    await entrar(page, CUENTAS.supervisor);
    await page.goto(`/espacios/${ESPACIO}/inicio`);
    await page.waitForLoadState('networkidle');
    const medida = await desborde(page);
    console.log('CP-625 ·', JSON.stringify(medida));
    await page.screenshot({ path: `${process.env.QA_SS307_SALIDA}/EV-CP-625_inicio_375.png`, fullPage: true });
    expect(medida.scrollWidth).toBeLessThanOrEqual(medida.clientWidth);
  });
});
