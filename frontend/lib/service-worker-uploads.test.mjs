import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const fuente = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
function entorno() {
  const eventos = {}, llamadas = { fetch: [], put: [], delete: [] };
  const respuesta = { ok: true, status: 200, type: 'basic', redirected: false, clone() { return this; } };
  const contexto = vm.createContext({
    URL, Request, Response,
    self: { location: { origin: 'https://sigma.example' }, addEventListener: (tipo, fn) => { eventos[tipo] = fn; }, clients: { claim: async () => {} }, skipWaiting() {} },
    fetch: async (...args) => { llamadas.fetch.push(args); return respuesta; },
    caches: {
      open: async () => ({ match: async () => undefined, put: async (...args) => { llamadas.put.push(args); }, keys: async () => [] }),
      keys: async () => ['sigma-sw-v1-estaticos', 'sigma-sw-v1-paginas', 'sigma-sw-v2-uploads-estaticos', 'otro-cache'],
      delete: async nombre => { llamadas.delete.push(nombre); },
    },
  });
  vm.runInContext(fuente, contexto);
  return { eventos, llamadas };
}
for (const ruta of ['/uploads/firmas/a.png', '/uploads/sustentos/a.pdf', '/uploads/firmas-usuarios/a.png', '/%75ploads/firmas/a.png', '/api/uploads/firmas/a.png']) {
  test(`HT-11: el service worker no intercepta ni precarga ${ruta}`, async () => {
    const { eventos, llamadas } = entorno();
    for (const mode of ['navigate', 'cors']) {
      eventos.fetch({ request: { url: 'https://sigma.example' + ruta, method: 'GET', mode, headers: new Headers() }, respondWith: () => assert.fail('Un archivo privado no debe salir de caché') });
    }
    let pendiente;
    eventos.message({ data: { tipo: 'cachear', url: ruta }, waitUntil: p => { pendiente = p; } });
    await pendiente;
    assert.equal(llamadas.fetch.length, 0);
    assert.equal(llamadas.put.length, 0);
  });
}
test('HT-11: al activar la actualización elimina las copias antiguas de firmas', async () => {
  const { eventos, llamadas } = entorno();
  let pendiente;
  eventos.activate({ waitUntil: p => { pendiente = p; } });
  await pendiente;
  assert.deepEqual(llamadas.delete.sort(), ['sigma-sw-v1-estaticos', 'sigma-sw-v1-paginas']);
});
test('HT-11: los recursos públicos estáticos conservan su caché', async () => {
  const { eventos, llamadas } = entorno();
  let pendiente;
  eventos.fetch({ request: new Request('https://sigma.example/logo.png'), respondWith: p => { pendiente = p; } });
  await pendiente;
  assert.equal(llamadas.fetch.length, 1);
  assert.equal(llamadas.put.length, 1);
});
