// HU-27 (OBS-58) — se ejecuta con `npm test` (node --test; Node 24 importa .ts directamente).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// localStorage mínimo, como el del navegador (Object.keys lista las claves).
function crearStorage() {
  const s = {};
  Object.defineProperties(s, {
    getItem: { value: (k) => (Object.hasOwn(s, k) ? s[k] : null) },
    setItem: { value: (k, v) => { s[k] = String(v); } },
    removeItem: { value: (k) => { delete s[k]; } },
  });
  return s;
}
globalThis.window = { localStorage: crearStorage() };

const { guardarNavegacionOffline, leerNavegacionOffline, borrarNavegacionOffline, esFalloDeConexion } =
  await import('./navegacion-offline.ts');

const menuMinsur = { resuelta: true, codigo: 'MINSUR', motor: 'pdf_descriptor', modulos: [{ clave: 'campo' }] };

beforeEach(() => {
  globalThis.window.localStorage = crearStorage();
});

test('guarda y recupera el menú por usuario y espacio', () => {
  guardarNavegacionOffline('7', 'MINSUR', menuMinsur);
  assert.deepEqual(leerNavegacionOffline('7', 'MINSUR'), menuMinsur);
});

test('otro usuario del mismo dispositivo no ve el menú del anterior', () => {
  guardarNavegacionOffline('7', 'MINSUR', menuMinsur);
  assert.equal(leerNavegacionOffline('8', 'MINSUR'), null);
});

test('cerrar sesión borra todas las copias; invalidar un espacio borra solo las suyas', () => {
  guardarNavegacionOffline('7', 'MINSUR', menuMinsur);
  guardarNavegacionOffline('7', 'CV', { ...menuMinsur, codigo: 'CV' });
  borrarNavegacionOffline('MINSUR');
  assert.equal(leerNavegacionOffline('7', 'MINSUR'), null);
  assert.ok(leerNavegacionOffline('7', 'CV'));
  borrarNavegacionOffline();
  assert.equal(leerNavegacionOffline('7', 'CV'), null);
});

test('solo cuenta como falta de conexión el fallo de red o el servidor caído', () => {
  for (const s of [0, 500, 502, 503, 504]) assert.equal(esFalloDeConexion(s), true, `status ${s}`);
  // Sin permiso o sin espacio no se usa la copia: el menú debe quedar vacío.
  for (const s of [401, 403, 404]) assert.equal(esFalloDeConexion(s), false, `status ${s}`);
});

test('un valor dañado no rompe: se trata como sin copia', () => {
  globalThis.window.localStorage.setItem('sigma:navegacion-offline:7:MINSUR', '{roto');
  assert.equal(leerNavegacionOffline('7', 'MINSUR'), null);
});
