import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coberturaDeJornadas } from '../app/(espacios)/espacios/[codigo]/(app)/analisis-datos/cobertura-jornadas.ts';
import { mostrarAvisoMuestreo } from '../app/(espacios)/espacios/[codigo]/(app)/analisis-datos/avisos-calidad.ts';

test('DEF-46: 8 h y 40 min se comparan con sus jornadas, sin 16 h nocturnas', () => {
  assert.deepEqual(coberturaDeJornadas([
    { jornadaMin: 480, coberturaMin: 480 }, { jornadaMin: 40, coberturaMin: 40 },
  ], { periodoMin: 1480, coberturaMin: 520 }), { periodoMin: 520, coberturaMin: 520, porcentaje: 100 });
});
test('DEF-46: la interrupción dentro de una jornada sí reduce su cobertura', () => {
  assert.deepEqual(coberturaDeJornadas([{ jornadaMin: 480, coberturaMin: 305 }], null), {
    periodoMin: 480, coberturaMin: 305, porcentaje: 64,
  });
});
test('DEF-46: sin jornadas conserva el respaldo y sin registros no inventa cobertura', () => {
  assert.equal(coberturaDeJornadas([], { periodoMin: 480, coberturaMin: 125 }).porcentaje, 26);
  assert.equal(coberturaDeJornadas([], null).porcentaje, null);
});
test('DEF-40/DEF-46: los motivos con fecha y el aviso TWA no generan cobertura duplicada', () => {
  for (const motivo of [
    '2026-11-26: Indicadores no disponibles: hay 40 min medidos.',
    '2026-11-26: Cobertura insuficiente: se midieron 125 de 480 min.',
    '2026-11-26: Cobertura insuficiente para el TWA: se midieron 120 min.',
    'Cobertura insuficiente para el TWA: se midieron 120 min.',
  ]) assert.equal(mostrarAvisoMuestreo(26, [motivo]), false, motivo);
  assert.equal(mostrarAvisoMuestreo(26, ['2026-11-26: Cadencia insuficiente: una lectura cada 10 min.']), true);
});
