// HT-52 — 409 de Idempotency-Key al resubir una ficha offline tras recargar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reintentarSiEnCurso } from './reintento-en-curso.ts';

const error = (status) => Object.assign(new Error(`HTTP ${status}`), { status });

test('un 409 se reintenta y devuelve la respuesta cuando el servidor termina', async () => {
  const esperas = [];
  let llamadas = 0;
  const res = await reintentarSiEnCurso(
    async () => {
      llamadas++;
      if (llamadas < 3) throw error(409);
      return { fichaId: 'f-1' };
    },
    [10, 20, 40],
    async (ms) => void esperas.push(ms),
  );
  assert.deepEqual(res, { fichaId: 'f-1' });
  assert.equal(llamadas, 3);
  assert.deepEqual(esperas, [10, 20]);
});

test('agotados los reintentos, el 409 llega al llamador', async () => {
  let llamadas = 0;
  await assert.rejects(
    reintentarSiEnCurso(
      async () => {
        llamadas++;
        throw error(409);
      },
      [1, 1],
      async () => {},
    ),
    { status: 409 },
  );
  assert.equal(llamadas, 3);
});

test('otros errores no se reintentan', async () => {
  for (const status of [0, 401, 422, 500]) {
    let llamadas = 0;
    await assert.rejects(
      reintentarSiEnCurso(
        async () => {
          llamadas++;
          throw error(status);
        },
        [1],
        async () => {},
      ),
      { status },
    );
    assert.equal(llamadas, 1, `status ${status}`);
  }
});
