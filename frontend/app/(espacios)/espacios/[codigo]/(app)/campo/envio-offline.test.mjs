// HU-27 (OBS-57) — se ejecuta con `npm test` (node --test; Node 24 importa .ts directamente).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seSubeSola } from './envio-offline.ts';

test('una ficha nueva (lista) se sube sola, con o sin error pasajero', () => {
  assert.equal(seSubeSola('lista', false), true);
  // Un corte de red o un 5xx deja el error anotado pero sigue en la subida automática.
  assert.equal(seSubeSola('lista', true), true);
});

test('una ficha que quedó "en revisión" con la opción B (sin error) también se sube sola', () => {
  assert.equal(seSubeSola('revision', false), true);
});

test('una ficha sin estado (guardada por versiones anteriores) se sube sola', () => {
  assert.equal(seSubeSola(undefined, false), true);
});

test('una ficha rechazada por el servidor queda retenida hasta corregirla', () => {
  assert.equal(seSubeSola('revision', true), false);
});
