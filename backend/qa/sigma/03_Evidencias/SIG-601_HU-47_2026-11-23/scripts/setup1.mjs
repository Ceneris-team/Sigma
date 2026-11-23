import { login, http, CLAVE } from './lib.mjs';
const o = await login('owner@sigma.pe');
console.log('owner', o.status);
for (const [codigo, nombre] of [['QAHU47A','QA Baja A'],['QAHU47B','QA Baja B']]) {
  const r = await http(o, 'POST', '/programas', { nombre, codigo });
  console.log(codigo, r.status, JSON.stringify(r.datos).slice(0, 300));
}
