import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resumir } from './resumir-p95-cadenas.mjs';
const muestra = (ms, exito = true) => ({
  evento: 'cadena_pdf_generada',
  ms,
  exito,
});
test('p95 usa rango más cercano, no el máximo; requiere veinte casos', () => {
  assert.equal(
    resumir(Array.from({ length: 20 }, (_, i) => muestra(i + 1))).p95Ms,
    19,
  );
  assert.equal(resumir([muestra(1)]).cumple, false);
});
test('10 segundos exactos incumplen el criterio estricto', () => {
  assert.equal(
    resumir(Array.from({ length: 20 }, () => muestra(10000))).cumple,
    false,
  );
  assert.equal(
    resumir(Array.from({ length: 20 }, () => muestra(9999))).cumple,
    true,
  );
});
test('los fallos no se ocultan detrás de un p95 favorable', () => {
  const r = resumir([
    ...Array.from({ length: 20 }, () => muestra(10)),
    muestra(20, false),
  ]);
  assert.equal(r.errores, 1);
  assert.equal(r.cumple, false);
});
test('un archivo vacío o métricas ajenas no demuestran rendimiento', () => {
  assert.equal(resumir([]).p95Ms, null);
  assert.equal(
    resumir([{ evento: 'pdf_renderizado', ms: 1, exito: true }]).cumple,
    false,
  );
});
test('SS-55: las métricas inválidas de cadenas no se omiten para dar un aprobado', () => {
  const r = resumir([...Array.from({ length: 20 }, () => muestra(1)), muestra(-1), muestra('2')]);
  assert.equal(r.invalidas, 2);
  assert.equal(r.cumple, false);
});
