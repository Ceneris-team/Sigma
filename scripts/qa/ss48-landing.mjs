import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from '../../backend/node_modules/playwright/index.mjs';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:3048');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname));
const salida = new URL('../../.artifacts/ss48/', import.meta.url);
await mkdir(salida, { recursive: true });

const navegador = await chromium.launch({
  channel: process.env.SS48_BROWSER_CHANNEL || undefined,
});
const resultados = [];
const pantallas = [
  { nombre: 'escritorio', width: 1440, height: 900, menuMovil: false },
  { nombre: 'tableta', width: 768, height: 1024, menuMovil: false },
  { nombre: 'celular', width: 390, height: 844, menuMovil: true },
  { nombre: 'celular-estrecho', width: 320, height: 640, menuMovil: true },
  { nombre: 'celular-horizontal', width: 667, height: 260, menuMovil: true },
];
const enlaces = [
  ['Funcionalidades', 'funcionalidades'],
  ['Beneficios', 'beneficios'],
  ['Contacto', 'contacto'],
  ['Inicio', 'inicio'],
];

try {
  for (const { nombre, width, height, menuMovil } of pantallas) {
    const contexto = await navegador.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    try {
      const pagina = await contexto.newPage();
      const respuesta = await pagina.goto(base.href);
      assert.equal(respuesta.status(), 200);
      await pagina.getByRole('heading', { level: 1 }).waitFor();
      const cabecera = pagina.getByRole('banner');
      const menu = pagina.getByRole('navigation', { name: 'Menú principal' });
      const boton = cabecera.getByRole('button', { name: /menú/ });
      const acceso = cabecera.getByRole('link', { name: 'Ingresar a SIGMA' });
      assert.equal(await acceso.isVisible(), true, 'El acceso debe quedar visible con el menú cerrado');
      assert.equal(await pagina.evaluate(() => document.documentElement.scrollWidth), width);
      const imagen = await pagina.screenshot();
      await writeFile(new URL(`${nombre}.png`, salida), imagen);

      if (menuMovil) {
        assert.equal(await boton.getAttribute('aria-expanded'), 'false');
        await boton.focus();
        await boton.press('Enter');
        await menu.waitFor();
        const cajaMenu = await menu.boundingBox();
        assert.ok(cajaMenu && cajaMenu.y + cajaMenu.height <= height);
        if (nombre === 'celular') {
          await writeFile(new URL('menu-celular.png', salida), await pagina.screenshot());
        }
        await menu.getByRole('link', { name: 'Inicio', exact: true }).focus();
        await pagina.keyboard.press('Escape');
        assert.equal(await boton.getAttribute('aria-expanded'), 'false');
        assert.equal(await boton.evaluate((el) => el === document.activeElement), true);
      }

      for (const [etiqueta, id] of enlaces) {
        if (menuMovil) await boton.click();
        await menu.getByRole('link', { name: etiqueta, exact: true }).click();
        await pagina.waitForURL((url) => url.hash === `#${id}`);
        assert.equal(await pagina.evaluate(() => document.activeElement?.id), id);
        const encabezado = await pagina.locator(`#${id} h${id === 'inicio' ? '1' : '2'}`).boundingBox();
        const cajaCabecera = await cabecera.boundingBox();
        assert.ok(encabezado && cajaCabecera && encabezado.y >= cajaCabecera.height
          && encabezado.y < height, `La cabecera cubre o desplaza fuera de la vista el título de ${id}`);
        if (menuMovil) assert.equal(await boton.getAttribute('aria-expanded'), 'false');
      }

      await acceso.click();
      await pagina.waitForURL((url) => url.pathname === '/login');
      await pagina.locator('input[type=password]').waitFor();
      resultados.push({ pantalla: nombre, ancho: width, alto: height, resultado: 'aprobado' });
    } finally {
      await contexto.close();
    }
  }
} finally {
  await navegador.close();
}

const informe = { historia: 'SS-48', aprobados: resultados.length, pantallas: resultados };
await writeFile(new URL('navegacion.json', salida), JSON.stringify(informe, null, 2) + '\n');
console.log(JSON.stringify(informe, null, 2));
