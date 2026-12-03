// QA · SS-253 · SS-17 (SS HU-12) · Ronda 1 · CP-348 a CP-350: agrupación de avisos (pura, sin React).
//   node --test backend/qa/sigma/scripts_ss17/qa-ss17-avisos.test.mjs   (Node 24 importa .ts)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const MOD = path.resolve(import.meta.dirname, '../../../../frontend/app/(espacios)/espacios/[codigo]/(app)/analisis-datos/avisos-calidad.ts');
const { agruparAvisos, tituloAgrupados, MAX_AVISOS_VISIBLES } = await import(pathToFileURL(MOD).href);
const av = (clave, tono) => ({ clave, tono, contenido: clave });
const claves = (l) => l.map((a) => a.clave);

test('CP-348 · 0 avisos: nada visible ni agrupado', () => {
  assert.deepEqual(agruparAvisos([]), { visibles: [], agrupados: [] });
});

for (const n of [1, 2, 3, 5, 12]) {
  test(`CP-349 · ${n} aviso(s): visibles = min(n,2), agrupados = n-2, sin pérdida ni duplicado`, () => {
    const lista = Array.from({ length: n }, (_, i) => av(`a${i}`, ['alarma', 'red', 'amber', 'info'][i % 4]));
    const r = agruparAvisos(lista);
    assert.equal(r.visibles.length, Math.min(n, MAX_AVISOS_VISIBLES));
    assert.equal(r.agrupados.length, Math.max(0, n - MAX_AVISOS_VISIBLES));
    const todas = [...claves(r.visibles), ...claves(r.agrupados)];
    assert.equal(new Set(todas).size, n);
    assert.deepEqual([...todas].sort(), claves(lista).sort());
    if (r.agrupados.length) assert.match(tituloAgrupados(r.agrupados.length), new RegExp(`^${r.agrupados.length} observaci(ón|ones) de calidad del dato$`));
  });
}

test('CP-349 · no muta el arreglo de entrada', () => {
  const lista = [av('x', 'info'), av('y', 'alarma'), av('z', 'red')];
  const copia = structuredClone(lista);
  agruparAvisos(lista);
  assert.deepEqual(lista, copia);
});

test('CP-350 · la alarma queda visible aunque llegue última entre muchos ámbar', () => {
  const r = agruparAvisos([av('m1', 'amber'), av('m2', 'amber'), av('m3', 'amber'), av('i', 'info'), av('alarma', 'alarma')]);
  assert.equal(r.visibles[0].clave, 'alarma');
  assert.ok(!claves(r.agrupados).includes('alarma'));
});

test('CP-350 · orden total por gravedad: alarma < red < amber < info, estable a igual gravedad', () => {
  const r = agruparAvisos([av('i1', 'info'), av('a1', 'amber'), av('r1', 'red'), av('i2', 'info'), av('a2', 'amber'), av('al', 'alarma'), av('r2', 'red')]);
  assert.deepEqual([...claves(r.visibles), ...claves(r.agrupados)], ['al', 'r1', 'r2', 'a1', 'a2', 'i1', 'i2']);
});

test('CP-350 · dos alarmas y dos rojos: las advertencias quedan plegadas, no se descartan', () => {
  const r = agruparAvisos([av('r1', 'red'), av('al1', 'alarma'), av('r2', 'red'), av('al2', 'alarma')]);
  assert.deepEqual(claves(r.visibles), ['al1', 'al2']);
  assert.deepEqual(claves(r.agrupados), ['r1', 'r2']);
});

// Ronda 2 · CP-352 (DEF-40): con el motivo de cobertura del backend la pantalla no añade un segundo aviso.
const { mostrarAvisoMuestreo } = await import(pathToFileURL(MOD).href);
test('CP-352 · DEF-40 · el aviso de la pantalla no repite el motivo de cobertura del backend', () => {
  const motivo = 'Cobertura insuficiente: se midieron 94 min de 250 min del periodo, menos del 50 % esperado.';
  assert.equal(mostrarAvisoMuestreo(38, [motivo]), false);
  assert.equal(mostrarAvisoMuestreo(38, [`2026-11-24: ${motivo}`]), false);
  assert.equal(mostrarAvisoMuestreo(38, ['Indicadores no disponibles: sin cadencia válida.']), false);
});
test('CP-352 · DEF-40 · sin diagnóstico del backend, la pantalla conserva su aviso de respaldo y otros motivos no lo ocultan', () => {
  assert.equal(mostrarAvisoMuestreo(38, []), true);
  assert.equal(mostrarAvisoMuestreo(38, ['Cadencia irregular entre lecturas.']), true);
  assert.equal(mostrarAvisoMuestreo(60, []), false);
  assert.equal(mostrarAvisoMuestreo(null, []), false);
});
