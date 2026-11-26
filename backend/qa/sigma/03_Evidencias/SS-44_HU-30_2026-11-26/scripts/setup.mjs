import { login, http, CLAVE, bd } from './lib.mjs';
const sql = bd();
const o = await login('owner@sigma.pe');
console.log('owner', o.status);
const reales = [['QAHU46A', 'QA Org Alfa'], ['QAHU46B', 'QA Org Beta'], ['QAHU46C', 'QA Org Gamma'], ['QAHU46D', 'QA Org Delta']];
for (const [cod, nombre] of reales) {
  const [ya] = await sql`SELECT id FROM programas WHERE codigo=${cod}`;
  if (ya) { console.log(cod, 'ya existe'); continue; }
  const r = await http(o, 'POST', '/programas', { nombre, codigo: cod });
  console.log(cod, r.status, r.status >= 300 ? JSON.stringify(r.datos).slice(0, 200) : '');
  for (const [n, rol] of [['admin', 'administrador'], ['sup', 'supervisor']]) {
    const u = await http(o, 'POST', '/usuarios', { nombres: 'QA ' + n, apellidos: cod, email: `${n}.${cod.toLowerCase()}@qa-hu46.example.com`, contrasena: CLAVE, rol, programa: cod }, { 'x-programa': cod }); // SS-44: como la pantalla, con el espacio activo en la cabecera
    if (u.status >= 300) console.log('  usuario', n, u.status, JSON.stringify(u.datos).slice(0, 200));
  }
}
const [demo] = await sql`SELECT id FROM programas WHERE codigo='QAHU46DEMO'`;
if (!demo) {
  const d = await http(o, 'POST', '/programas/demo', { nombre: 'QA Demo Épsilon', codigo: 'QAHU46DEMO', plantilla: 'SM' }); // SS-44: la base local no tiene presets de ficha; MINSUR exige uno
  console.log('demo', d.status, d.status >= 300 ? JSON.stringify(d.datos).slice(0, 200) : '');
}
const r = await sql`SELECT p.codigo, o.plan, o.estado, p.es_demo FROM programas p JOIN organizaciones o ON o.id=p.id WHERE p.codigo LIKE 'QAHU46%' ORDER BY 1`;
console.log(JSON.stringify(r));
await sql.end();
