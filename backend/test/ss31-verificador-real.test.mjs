import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { verificarAlmacenamientoReal } from '../scripts/ss31-almacenamiento-real.mjs';

const require = createRequire(import.meta.url);
require('dotenv').config({ quiet: true });

test('SS-31: verifica el recorrido y la limpieza del verificador con un doble explícito, sin acreditar ClamAV real', async () => {
  const limpio = Buffer.from('documento sintético limpio');
  const marcado = Buffer.from('documento marcado por el doble de prueba');
  const llamadas = [];
  const doble = { async escanear(buffer) {
    llamadas.push(Buffer.from(buffer));
    return Promise.resolve(buffer.equals(marcado) ? 'infectado' : 'limpio');
  } };
  const cwd = process.cwd();
  const resultado = await verificarAlmacenamientoReal(doble, limpio, marcado);
  assert.deepEqual(llamadas, [limpio, marcado, limpio]);
  assert.equal(resultado.cuarentenaPrivadaConfirmada, true);
  assert.equal(resultado.sinPublicacionDelDetectado, true);
  assert.equal(resultado.cuotaAgotadaRechazada413, true);
  assert.equal(resultado.motorNoDisponibleRechazado503, true);
  assert.equal(process.cwd(), cwd);
});
