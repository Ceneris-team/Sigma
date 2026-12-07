import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resumirJest, aMarkdown } from './resumir-jest.mjs';

const completo = () => ({ success: true, numTotalTests: 3, numPassedTests: 3, numFailedTests: 0, numPendingTests: 0, numFailedTestSuites: 0, testResults: [] });
test('el resumen identifica el commit/run y limita su alcance a Jest', () => {
  const r = resumirJest(completo(), { GITHUB_SHA: 'a'.repeat(40), GITHUB_REPOSITORY: 'Ceneris-team/Sigma', GITHUB_RUN_ID: '123' });
  assert.equal(r.estado, 'APROBADAS');
  assert.equal(r.ejecucion, 'https://github.com/Ceneris-team/Sigma/actions/runs/123');
  assert.match(aMarkdown(r), /no acredita lint/);
});
test('un fallo de suite, una omisión o cero pruebas nunca se presenta aprobado', () => {
  assert.equal(resumirJest({ ...completo(), numFailedTestSuites: 1 }).estado, 'FALLIDAS');
  assert.equal(resumirJest({ ...completo(), numPassedTests: 2, numPendingTests: 1 }).estado, 'INCOMPLETAS');
  assert.equal(resumirJest({ ...completo(), numTotalTests: 0, numPassedTests: 0 }).estado, 'INCOMPLETAS');
  assert.equal(resumirJest({ ...completo(), success: false }).estado, 'FALLIDAS');
  assert.equal(resumirJest({ ...completo(), numTotalTests: 4 }).estado, 'INCOMPLETAS');
  assert.equal(resumirJest({ ...completo(), wasInterrupted: true }).estado, 'INCOMPLETAS');
});
test('no copia mensajes, datos de fixtures, rutas privadas ni valores del entorno', () => {
  const r = resumirJest({ ...completo(), success: false, testResults: [{ status: 'failed', name: 'C:\\privado\\caso.spec.ts', message: 'VALOR_PRIVADO' }] }, { GITHUB_TOKEN: 'VALOR_PRIVADO' });
  const md = aMarkdown(r);
  assert(!md.includes('VALOR_PRIVADO')); assert(!md.includes('C:\\privado'));
  assert.match(md, /caso\.spec\.ts/);
  assert.match(md, /PENDIENTE_DE_EJECUCION_REMOTA/);
});
test('un reporte truncado o con recuentos inconsistentes no acredita pruebas', () => {
  assert.throws(() => resumirJest({}), /INVALIDO/);
  assert.throws(() => resumirJest({ ...completo(), numPassedTests: 4 }), /INVALIDO/);
});
