// HU-11 (SIG-615) — se ejecuta con `npm test` (node --test; Node 24 importa .ts directamente).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { agruparAvisos, tituloAgrupados, MAX_AVISOS_VISIBLES } = await import('./avisos-calidad.ts');

const aviso = (clave, tono) => ({ clave, tono, contenido: clave });
const claves = (lista) => lista.map((a) => a.clave);

test('muestra como máximo dos avisos', () => {
  assert.equal(MAX_AVISOS_VISIBLES, 2);
  const r = agruparAvisos([
    aviso('a', 'amber'),
    aviso('b', 'amber'),
    aviso('c', 'info'),
    aviso('d', 'amber'),
    aviso('e', 'red'),
  ]);
  assert.equal(r.visibles.length, 2);
  assert.equal(r.agrupados.length, 3);
});

test('los más graves quedan a la vista y el resto agrupado, sin perder ninguno', () => {
  const r = agruparAvisos([
    aviso('info', 'info'),
    aviso('muestreo', 'amber'),
    aviso('deriva', 'red'),
    aviso('alarma', 'alarma'),
    aviso('motivo', 'amber'),
  ]);
  assert.deepEqual(claves(r.visibles), ['alarma', 'deriva']);
  assert.deepEqual(claves(r.agrupados), ['muestreo', 'motivo', 'info']);
});

test('a igual gravedad conserva el orden de llegada', () => {
  const r = agruparAvisos([aviso('x', 'amber'), aviso('y', 'amber'), aviso('z', 'amber')]);
  assert.deepEqual(claves(r.visibles), ['x', 'y']);
  assert.deepEqual(claves(r.agrupados), ['z']);
});

test('con dos o menos no agrupa nada', () => {
  assert.deepEqual(agruparAvisos([]), { visibles: [], agrupados: [] });
  const r = agruparAvisos([aviso('a', 'info'), aviso('b', 'red')]);
  assert.deepEqual(claves(r.visibles), ['b', 'a']);
  assert.equal(r.agrupados.length, 0);
});

test('el grupo se titula «N observaciones de calidad del dato»', () => {
  assert.equal(tituloAgrupados(1), '1 observación de calidad del dato');
  assert.equal(tituloAgrupados(3), '3 observaciones de calidad del dato');
});
