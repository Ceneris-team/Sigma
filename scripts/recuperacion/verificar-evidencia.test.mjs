import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { evaluar, codigoSalida, CONTROLES } from './verificar-evidencia.mjs';

function registro() {
  return {
    tipo: 'simulacro', ejercicioId: 'SINTETICO', responsable: 'Prueba unitaria',
    origenRegion: 'region-a', destinoRegion: 'region-b', backupId: 'sintetico', commit: 'sintetico',
    incidenteEn: '2026-01-01T10:00:00Z', puntoCoherenteEn: '2026-01-01T09:45:00Z',
    servicioRestablecidoEn: '2026-01-01T14:00:00Z',
    controles: Object.fromEntries(CONTROLES.map(c => [c, true])),
    evidencias: { operacionPitr: 'sintetica', manifiestoArchivos: 'sintetica',
      validacionFuncional: 'sintetica', marcadorRecuperado: 'sintetica' },
  };
}

test('acepta los límites exactos de 15 minutos y 4 horas sin certificar operación', () => {
  const r = evaluar(registro());
  assert.equal(codigoSalida(r), 0);
  assert.equal(r.rpoSegundos, 900);
  assert.equal(r.rtoSegundos, 14400);
  assert.match(r.alcance, /no acredita/);
});
test('un segundo sobre el RPO falla', () => {
  const r = registro(); r.puntoCoherenteEn = '2026-01-01T09:44:59Z';
  assert.equal(codigoSalida(evaluar(r)), 1);
});
test('un milisegundo sobre el RTO falla sin redondeo', () => {
  const r = registro(); r.servicioRestablecidoEn = '2026-01-01T14:00:00.001Z';
  assert.equal(codigoSalida(evaluar(r)), 1);
});
test('no acepta fechas sin zona ni días inexistentes', () => {
  for (const fecha of ['2026-01-01T10:00:00', '2026-02-30T10:00:00Z', null, '']) {
    const r = registro(); r.incidenteEn = fecha;
    assert.equal(codigoSalida(evaluar(r)), 2);
  }
});
test('rechaza secuencias temporales imposibles', () => {
  const r = registro(); r.puntoCoherenteEn = '2026-01-01T10:01:00Z';
  assert.equal(codigoSalida(evaluar(r)), 2);
  r.puntoCoherenteEn = '2026-01-01T09:55:00Z'; r.servicioRestablecidoEn = '2026-01-01T09:59:00Z';
  assert.equal(codigoSalida(evaluar(r)), 2);
});
test('una región igual no demuestra copia externa', () => {
  const r = registro(); r.destinoRegion = ' REGION-A ';
  assert.equal(codigoSalida(evaluar(r)), 1);
});
test('cada control fallido impide declarar cumplimiento', () => {
  for (const control of CONTROLES) {
    const r = registro(); r.controles[control] = false;
    assert.equal(codigoSalida(evaluar(r)), 1);
  }
});
test('un control ausente o un texto true no se interpreta como aprobado', () => {
  const r = registro(); delete r.controles.salud;
  assert.equal(codigoSalida(evaluar(r)), 2);
  r.controles.salud = 'true';
  assert.equal(codigoSalida(evaluar(r)), 2);
});
test('exige referencias de evidencia y responsable', () => {
  const r = registro(); r.evidencias = {};
  assert.equal(codigoSalida(evaluar(r)), 2);
  const otro = registro(); otro.responsable = '';
  assert.equal(codigoSalida(evaluar(otro)), 2);
});
test('plantilla incompleta, valores nulos o modo simulado no aprueban', () => {
  for (const r of [null, [], {}, { ...registro(), tipo: 'plantilla' }]) {
    assert.equal(codigoSalida(evaluar(r)), 2);
  }
});
test('no acepta un cierre futuro como una operación realizada', () => {
  const r = registro(); r.servicioRestablecidoEn = '2099-01-01T10:00:00Z';
  assert.equal(codigoSalida(evaluar(r)), 2);
});
test('CLI devuelve 2 ante archivo inexistente sin divulgar su contenido', () => {
  const cli = fileURLToPath(new URL('./verificar-evidencia.mjs', import.meta.url));
  const r = spawnSync(process.execPath, [cli, 'no-existe-ht27.json'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /No se pudo evaluar/);
});

