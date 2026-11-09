// HU-27 — se ejecuta con `npm test` (node --test; Node 24 importa .ts directamente).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cifrarJson, descifrarJson, generarLlave } from './cifrado.ts';

const ficha = {
  dniEvaluado: '45871236',
  nombreEvaluado: 'Juan Pérez',
  _sync: { fotos: [{ nombre: 'punto-1.jpg', base64: 'data:image/jpeg;base64,/9j/4AAQ' }] },
};

test('lo cifrado no contiene el texto original y se recupera igual', async () => {
  const llave = await generarLlave();
  const cifrado = await cifrarJson(llave, ficha, 'campo-sm:abc');
  const bytes = Buffer.from(cifrado.datos).toString('latin1');
  assert.ok(!bytes.includes('45871236'), 'el DNI no debe verse en claro');
  assert.ok(!bytes.includes('Juan'), 'el nombre no debe verse en claro');
  assert.deepEqual(await descifrarJson(llave, cifrado, 'campo-sm:abc'), ficha);
});

test('la llave no se puede exportar', async () => {
  const llave = await generarLlave();
  assert.equal(llave.extractable, false);
  await assert.rejects(crypto.subtle.exportKey('raw', llave));
});

test('un registro no descifra con el id de otro (no se pueden intercambiar fichas)', async () => {
  const llave = await generarLlave();
  const cifrado = await cifrarJson(llave, ficha, 'campo-sm:abc');
  await assert.rejects(descifrarJson(llave, cifrado, 'campo-sm:otro'));
});

test('otra llave (otro dispositivo) no puede descifrar', async () => {
  const cifrado = await cifrarJson(await generarLlave(), ficha, 'campo-sm:abc');
  await assert.rejects(descifrarJson(await generarLlave(), cifrado, 'campo-sm:abc'));
});

test('cada guardado usa un IV distinto', async () => {
  const llave = await generarLlave();
  const a = await cifrarJson(llave, ficha, 'x:1');
  const b = await cifrarJson(llave, ficha, 'x:1');
  assert.notDeepEqual(Buffer.from(a.iv), Buffer.from(b.iv));
});
