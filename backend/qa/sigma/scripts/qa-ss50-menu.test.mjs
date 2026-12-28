/** QA · SS-50 / HT-28 · casos de borde del menú por tenant (CP-513 a CP-518, CP-519).
 * Independiente de frontend/lib/menu-tenant.test.mjs: aquí van los escenarios que
 * esa suite no cubre (módulo activo no visible, subítems de módulo apagado,
 * empate de orden, estado vacío, hash en la ruta y ausencia de nombres de cliente
 * en los href que el menú produce).
 * Ejecutar desde la raíz del repo:
 *   node --test backend/qa/sigma/scripts/qa-ss50-menu.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import path from 'node:path';

registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (error) {
      if (specifier.startsWith('.') && !path.extname(specifier)) return next(`${specifier}.ts`, context);
      throw error;
    }
  },
});

const lib = path.resolve(import.meta.dirname, '../../../../frontend/lib');
const { construirMenuTenant, rutaVisibleParaTenant } = await import(`file://${lib}/menu-tenant.ts`);
const { rutaEspacio } = await import(`file://${lib}/rutas-espacio.ts`);
const { MODULOS_RUTAS } = await import(`file://${lib}/modulos-rutas.ts`);

const modulo = (clave, orden = 0) => ({ clave, etiqueta: clave, icono: null, orden });
const TODOS = Object.keys(MODULOS_RUTAS);
const estadoCompleto = (motor) => ({
  motor,
  modulosActivos: [...TODOS],
  modulos: TODOS.map((k, i) => modulo(k, i)),
});

test('CP-513/514 · un módulo activo que el rol no ve no entra en el menú', () => {
  const e = estadoCompleto('excel_plantilla');
  const visible = construirMenuTenant(e).map((m) => m.clave);
  assert.ok(visible.length > 0, 'el menú completo no debería quedar vacío');
  // Se quita de `modulos` (lo que devuelve el API para el rol) pero se deja activo.
  const quitado = visible[visible.length - 1];
  e.modulos = e.modulos.filter((m) => m.clave !== quitado);
  assert.ok(!construirMenuTenant(e).map((m) => m.clave).includes(quitado),
    `${quitado} sigue en el menú pese a no ser visible para el rol`);
  assert.equal(rutaVisibleParaTenant(e, construirMenuTenant(estadoCompleto('excel_plantilla')).at(-1).href), false);
});

test('CP-515 · un módulo apagado no es navegable ni por URL directa', () => {
  const e = estadoCompleto('pdf_descriptor');
  const uno = construirMenuTenant(e)[0];
  assert.equal(rutaVisibleParaTenant(e, uno.href), true);
  e.modulosActivos = e.modulosActivos.filter((k) => k !== uno.clave);
  assert.equal(rutaVisibleParaTenant(e, uno.href), false, `${uno.href} sigue navegable con el módulo apagado`);
});

test('CP-516/517 · empate de orden, duplicados y clave desconocida no rompen el menú', () => {
  const e = {
    motor: 'excel_plantilla',
    modulosActivos: ['inicio', 'cadenas', 'no-existe'],
    modulos: [modulo('cadenas', 5), modulo('inicio', 5), modulo('cadenas', 5), modulo('no-existe', 5)],
  };
  const claves = construirMenuTenant(e).map((m) => m.clave);
  assert.deepEqual(claves, ['cadenas', 'inicio'], 'con el mismo orden debe respetar el orden de llegada y no duplicar');
  assert.equal(new Set(claves).size, claves.length);
});

test('CP-517 · estado vacío devuelve un menú vacío sin lanzar', () => {
  for (const motor of ['excel_plantilla', 'pdf_descriptor'])
    assert.deepEqual(construirMenuTenant({ motor, modulosActivos: [], modulos: [] }), []);
});

test('CP-518 · los subítems de un módulo apagado se filtran', () => {
  const e = estadoCompleto('pdf_descriptor');
  const conSub = construirMenuTenant(e).find((m) => (m.subItems?.length ?? 0) > 0);
  assert.ok(conSub, 'se esperaba al menos un módulo con subítems en pdf_descriptor');
  for (const s of conSub.subItems) assert.equal(rutaVisibleParaTenant(e, s.href), true);
  e.modulosActivos = e.modulosActivos.filter((k) => k !== conSub.clave);
  const despues = construirMenuTenant(e).find((m) => m.clave === conSub.clave);
  assert.equal(despues, undefined, 'el módulo apagado no debe quedar con sus subítems');
});

test('CP-518 · una ruta con ancla se resuelve igual que con query', () => {
  const e = estadoCompleto('excel_plantilla');
  const href = construirMenuTenant(e)[0].href;
  assert.equal(rutaVisibleParaTenant(e, `${href}#seccion`), true);
  assert.equal(rutaVisibleParaTenant(e, `${href}?a=1#b`), true);
});

test('CP-519 · ningún href del menú lleva nombre de cliente, en los dos motores', () => {
  const prohibido = /(cerro|cv\b|-cv|san-?martin|\bsm\b|minsur)/i;
  for (const motor of ['excel_plantilla', 'pdf_descriptor']) {
    for (const item of construirMenuTenant(estadoCompleto(motor))) {
      assert.ok(!prohibido.test(item.href), `${motor}: href con nombre de cliente → ${item.href}`);
      for (const s of item.subItems ?? [])
        assert.ok(!prohibido.test(s.href), `${motor}: subítem con nombre de cliente → ${s.href}`);
    }
  }
});

test('CP-519 · el mismo estado produce el mismo menú sea cual sea el código del espacio', () => {
  const base = construirMenuTenant(estadoCompleto('excel_plantilla')).map((m) => m.href);
  for (const codigo of ['CV', 'SM', 'MINSUR', 'OTRO-TENANT'])
    assert.deepEqual(base.map((h) => rutaEspacio(codigo, h)), base.map((h) => `/espacios/${codigo}${h}`));
});
