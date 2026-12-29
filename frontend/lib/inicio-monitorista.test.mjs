import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { NextRequest } from 'next/server.js';

registerHooks({
  resolve(nombre, ctx, next) {
    if (nombre === 'next/server') return next('next/server.js', ctx);
    if (nombre.startsWith('./') && ctx.parentURL.endsWith('.ts') && !nombre.endsWith('.ts')) return next(nombre + '.ts', ctx);
    return next(nombre, ctx);
  },
});
const { proxy } = await import('../proxy.ts');

for (const [rol, ruta, modulos, esperado] of [
  ['monitorista', 'campo', ['analisis_datos'], 'panel'],
  ['monitorista', 'campo', ['campo', 'analisis_datos'], 'campo'],
  ['monitorista', 'campo', ['inicio'], '404'],
  ['monitorista', 'campo/ficha', ['analisis_datos'], '404'],
  ['supervisor', 'campo', ['analisis_datos'], '404'],
]) {
  test(`SS-551: ${rol} en ${ruta} con ${modulos} → ${esperado}`, async t => {
    const codigo = 'ESPACIO';
    const sub = crypto.randomUUID();
    const jwt = Buffer.from(JSON.stringify({sub, rolNombre:rol, programaCodigo:codigo})).toString('base64url');
    const base = 'https://sigma.test/espacios/' + codigo + '/';
    t.mock.method(globalThis, 'fetch', async () => Response.json({
      codigo, modulosActivos:modulos, modulos:modulos.map(clave => ({clave})),
    }));
    const r = await proxy(new NextRequest(base + ruta, {headers:{cookie:'sigma_token=e2e.' + jwt + '.fixture'}}));
    if (esperado === 'panel') {
      assert.equal(r.status, 307);
      assert.equal(r.headers.get('location'), base + 'analisis-datos');
      assert.equal(r.headers.get('cache-control'), 'no-store');
    } else if (esperado === '404') {
      assert.match(r.headers.get('x-middleware-rewrite'), /_modulo-no-disponible/);
    } else assert.equal(r.headers.get('x-middleware-next'), '1');
  });
}
