import { login, http, bd } from './lib.mjs';
const o = await login('owner@sigma.pe'); const sql = bd();
for (const body of [{ plantilla: 'MINSUR', modulos: ['inicio'] }, { plantilla: 'SM' }, { plantilla: 'SM', modulos: ['inicio'] }]) {
  const d = await http(o, 'POST', '/programas/demo', { nombre: 'QA Demo Épsilon', codigo: 'QAHU46DEMO', ...body });
  console.log(JSON.stringify(body), d.status, JSON.stringify(d.datos).slice(0, 160));
  if (d.status < 300) break;
}
console.log(JSON.stringify(await sql`SELECT codigo, es_demo FROM programas WHERE codigo='QAHU46DEMO'`));
await sql.end();
