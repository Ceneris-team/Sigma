import { login, http, CLAVE, bd } from './lib.mjs';
const sql = bd();
const o = await login('owner@sigma.pe');
console.log('owner', o.status);
// G1 contratación, G2 prueba 14, G3 prueba 30, G4 prueba vencida, G5 plan con gases, G6 sin nada, G7 cancelación desde prueba
const espacios = [['QAHU48A', 'QA Gases A (contrata/cancela)'], ['QAHU48B', 'QA Gases B (prueba 14)'], ['QAHU48C', 'QA Gases C (prueba 30)'], ['QAHU48D', 'QA Gases D (prueba vence)'], ['QAHU48E', 'QA Gases E (plan con gases)'], ['QAHU48F', 'QA Gases F (sin nada)'], ['QAHU48G', 'QA Gases G (prueba y cancela)']];
for (const [cod, nombre] of espacios) {
  const [ya] = await sql`SELECT id FROM programas WHERE codigo=${cod}`;
  if (ya) { console.log(cod, 'ya existe'); continue; }
  const r = await http(o, 'POST', '/programas', { nombre, codigo: cod });
  console.log(cod, r.status, r.status >= 300 ? JSON.stringify(r.datos).slice(0, 200) : '');
  for (const [n, rol] of [['admin', 'administrador'], ['sup', 'supervisor']]) {
    const u = await http(o, 'POST', '/usuarios', { nombres: 'QA ' + n, apellidos: cod, email: `${n}.${cod.toLowerCase()}@qa-hu48.example.com`, contrasena: CLAVE, rol, programa: cod });
    if (u.status >= 300) console.log('  usuario', n, u.status, JSON.stringify(u.datos).slice(0, 200));
  }
}
await sql`UPDATE organizaciones SET plan='profesional' WHERE id=(SELECT tenant_id FROM programas WHERE codigo='QAHU48E')`;
const r = await sql`SELECT p.codigo, o.plan FROM programas p JOIN organizaciones o ON o.id=p.tenant_id WHERE p.codigo LIKE 'QAHU48%' ORDER BY 1`;
console.log(JSON.stringify(r));
const est = await http(o, 'GET', '/configuracion-espacio/QAHU48A/complementos/gases');
console.log('estado A', est.status, JSON.stringify(est.datos));
await sql.end();
