import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simularEvidencia } from './simular-evidencia-ss26.mjs';

test('el reporte prueba las cuatro familias y nunca acredita una revocación real', async () => {
  const reporte = await simularEvidencia(Date.parse('2026-12-02T12:00:00Z'));
  assert.equal(reporte.resultadoSimulacion, 'PASA');
  assert.equal(reporte.resultados.length, 9);
  assert.deepEqual([...new Set(reporte.resultados.map(r => r.familia))], ['postgres', 'jwt', 'smtp', 'emos-retirado']);
  for (const campo of ['acreditaCP391', 'acreditaCP395aCP398', 'acreditaCP402', 'aptoParaCierreSS26']) assert.equal(reporte[campo], false);
  assert.equal(reporte.entorno, 'simulacion-local');
  assert.equal(reporte.tipoEvidencia, 'SIMULACION_SIN_ACCESOS_REALES');
  assert.equal(reporte.conexionesReales, 0);
  const texto = JSON.stringify(reporte);
  assert(!texto.includes('postgresql://'));
  assert(!texto.includes('sinFirmaReal'));
  assert(!texto.includes('SS26_STAGING_'));
});
