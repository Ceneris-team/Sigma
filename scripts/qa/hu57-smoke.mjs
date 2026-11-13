/** HU-57: smoke anónimo contra una instancia local, sin credenciales. */
import assert from 'node:assert/strict';

const base = new URL(process.argv[2] ?? 'http://localhost:3002');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname), 'Esta comprobación solo admite una instancia local.');
const casos = [];
async function obtener(ruta) {
  return fetch(new URL(ruta, base), { redirect: 'manual', signal: AbortSignal.timeout(15000) });
}
const inicio = await obtener('/');
assert.equal(inicio.status, 200);
assert.equal(inicio.headers.get('location'), null);
const html = await inicio.text();
assert.match(html, /Del campo al informe/);
casos.push('Landing pública sin cookie: HTTP 200 y contenido de SIGMA');
for (const id of ['inicio', 'funcionalidades', 'beneficios', 'contacto']) {
  assert.ok(html.includes(`id="${id}"`), `Falta la sección ${id}`);
  assert.ok(html.includes(`href="#${id}"`), `Falta el enlace ${id}`);
}
assert.ok(html.includes('href="/login"'));
assert.ok(html.includes('href="https://ceneris.com/"'));
casos.push('Secciones, acceso al software y canal de contacto presentes');
assert.equal((await obtener('/login')).status, 200);
casos.push('Login existente accesible');
for (const ruta of ['/seleccionar-espacio', '/espacios/MINSUR/analisis-datos']) {
  const respuesta = await obtener(ruta);
  assert.equal(respuesta.status, 307);
  const destino = new URL(respuesta.headers.get('location'), base);
  assert.equal(destino.pathname, '/login');
  assert.equal(destino.searchParams.get('next'), ruta);
  casos.push(`Ruta privada ${ruta} mantiene redirección con destino de regreso`);
}
console.log(JSON.stringify({ fecha: new Date().toISOString(), base: base.origin, sinCredenciales: true, aprobados: casos.length, casos }, null, 2));
