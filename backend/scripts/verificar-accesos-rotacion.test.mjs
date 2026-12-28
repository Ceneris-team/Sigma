import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { verificarAccesos } from './verificar-accesos-rotacion.mjs';
const tiempo = Date.parse('2026-12-02T12:00:00Z');
const jwt = id => `cabecera.${Buffer.from(JSON.stringify({ sub: id, exp: tiempo / 1000 + 3600 })).toString('base64url')}.firma`;
const prefijo = 'SS26_STAGING_';
const env = datos => Object.fromEntries(Object.entries(datos).map(([k, v]) => [prefijo + k, v]));
function postgresDePrueba(usuario, base = 'base') {
  const url = new URL('postgresql://example.invalid');
  url.username = usuario;
  url.password = randomUUID();
  url.pathname = base;
  return url.href;
}
const credenciales = env({
  POSTGRES_ACTUAL: postgresDePrueba('nuevo'),
  POSTGRES_ANTERIOR: postgresDePrueba('viejo'),
});

test('SQL acepta la nueva y exige rechazo explícito de contraseña de la anterior', async () => {
  const r = await verificarAccesos(['staging', 'postgres'], credenciales, { postgres: url => url.includes('nuevo:') ? Promise.resolve(true) : Promise.reject({ code: '28P01' }) }, tiempo);
  assert.equal(r.codigo, 0); assert.equal(r.informe.accesoAnterior, 'RECHAZADA');
  assert.equal(r.informe.continuidadFuncional, 'PENDIENTE_DE_VERIFICAR');
  const texto = JSON.stringify(r);
  for (const valor of Object.values(credenciales)) {
    assert(!texto.includes(valor));
    assert(!texto.includes(new URL(valor).password));
  }
});
test('contraseña anterior aún válida impide acreditar la revocación', async () => {
  const r = await verificarAccesos(['staging', 'postgres'], credenciales, { postgres: async () => true }, tiempo);
  assert.equal(r.codigo, 1);
});
for (const code of ['ETIMEDOUT', 'ENOTFOUND', '28000', '3D000', '42501']) test(`SQL ${code} no acredita revocación`, async () => {
  const r = await verificarAccesos(['staging', 'postgres'], credenciales, { postgres: () => Promise.reject({ code }) }, tiempo);
  assert.equal(r.codigo, 1); assert.equal(r.informe.accesoAnterior, 'INCONCLUSA');
});
test('no compara credenciales de bases distintas', async () => {
  await assert.rejects(verificarAccesos(['staging', 'postgres'], { ...credenciales, SS26_STAGING_POSTGRES_ACTUAL: postgresDePrueba('nuevo', 'otra') }), /NO_COMPARABLE/);
});
test('no usa variables de staging para producción', async () => {
  await assert.rejects(verificarAccesos(['production', 'postgres'], credenciales), /INCOMPLETA/);
});
test('JWT prueba tokens no vencidos: nuevo 200 y anterior 401', async () => {
  const r = await verificarAccesos(['staging', 'jwt'], env({ JWT_ACTUAL: jwt('nuevo'), JWT_ANTERIOR: jwt('anterior'), JWT_ENDPOINT: 'https://example.invalid/auth/me' }), { jwt: async (_url, token) => token === jwt('nuevo') ? 200 : 401 }, tiempo);
  assert.equal(r.codigo, 0); assert(!JSON.stringify(r).includes(jwt('anterior')));
});
test('JWT vencido no demuestra revocación y no genera peticiones', async () => {
  let peticiones = 0;
  await assert.rejects(verificarAccesos(['staging', 'jwt'], env({ JWT_ACTUAL: jwt('nuevo'), JWT_ANTERIOR: jwt('viejo'), JWT_ENDPOINT: 'https://example.invalid/auth/me' }), { jwt: async () => { peticiones++; return 401; } }, tiempo + 7200000), /TOKENS_NO_COMPARABLES/);
  assert.equal(peticiones, 0);
});
test('JWT 403 o fallo de red no son prueba de revocación', async () => {
  const datos = env({ JWT_ACTUAL: jwt('nuevo'), JWT_ANTERIOR: jwt('viejo'), JWT_ENDPOINT: 'https://example.invalid/auth/me' });
  for (const adaptador of [async () => 403, async () => { throw Error('dato privado'); }]) {
    const r = await verificarAccesos(['staging', 'jwt'], datos, { jwt: adaptador }, tiempo);
    assert.equal(r.codigo, 1); assert(!JSON.stringify(r).includes('dato privado'));
  }
});
test('SMTP exige autenticación nueva y rechazo 535 de la anterior, sin enviar correo', async () => {
  const datos = env({ SMTP_HOST: 'example.invalid', SMTP_PORT: '465', SMTP_USER_ACTUAL: 'nuevo', SMTP_PASS_ACTUAL: 'prueba-nueva', SMTP_USER_ANTERIOR: 'viejo', SMTP_PASS_ANTERIOR: 'prueba-vieja' });
  const r = await verificarAccesos(['staging', 'smtp'], datos, { smtp: async (_h, _p, auth) => { if (auth.user === 'viejo') throw { code: 'EAUTH', responseCode: 535 }; return true; } }, tiempo);
  assert.equal(r.codigo, 0); assert.equal(r.informe.continuidadFuncional, 'PENDIENTE_DE_VERIFICAR');
  const red = await verificarAccesos(['staging', 'smtp'], datos, { smtp: () => Promise.reject({ code: 'ETIMEDOUT' }) }, tiempo);
  assert.equal(red.codigo, 1);
});
test('EMOs retirado solo comprueba rechazo del acceso histórico, nunca inventa proveedor nuevo', async () => {
  const r = await verificarAccesos(['staging', 'emos-retirado'], env({ EMOS_ANTERIOR: postgresDePrueba('historico') }), { postgres: () => Promise.reject({ code: '28P01' }) }, tiempo);
  assert.equal(r.codigo, 0); assert.equal(r.informe.accesoNuevo, 'NO_APLICA');
});

test('SMTP 534 por mecanismo de autenticación no acredita revocación', async () => {
  const datos = env({ SMTP_HOST: 'example.invalid', SMTP_PORT: '465', SMTP_USER_ACTUAL: 'nuevo', SMTP_PASS_ACTUAL: 'prueba-nueva', SMTP_USER_ANTERIOR: 'viejo', SMTP_PASS_ANTERIOR: 'prueba-vieja' });
  const r = await verificarAccesos(['staging', 'smtp'], datos, { smtp: async (_h, _p, auth) => { if (auth.user === 'viejo') throw { code: 'EAUTH', responseCode: 534 }; return true; } }, tiempo);
  assert.equal(r.codigo, 1);
  assert.equal(r.informe.accesoNuevo, 'ACEPTADA');
  assert.equal(r.informe.accesoAnterior, 'INCONCLUSA');
});
