import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resumir } from './resumir-p95-cadenas.mjs';
test('CP-502: dos líneas ilegibles invalidan veinte éxitos en la CLI', () => {
  const dir = mkdtempSync(join(tmpdir(), 'p95-'));
  const file = join(dir, 'datos.jsonl');
  try {
    writeFileSync(file, JSON.stringify(muestra(20)).concat('\n').repeat(20) + '{"evento":\ntexto roto\n');
    const r = spawnSync(process.execPath, [fileURLToPath(new URL('./resumir-p95-cadenas.mjs', import.meta.url)), file], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.equal(JSON.parse(r.stdout).invalidas, 2);
    assert.equal(JSON.parse(r.stdout).cumple, false);
  } finally {
    unlinkSync(file);
    rmdirSync(dir);
  }
});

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
