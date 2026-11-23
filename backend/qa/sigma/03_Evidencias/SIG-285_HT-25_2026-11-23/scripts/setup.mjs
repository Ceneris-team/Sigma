import { login, http, CLAVE, bd } from './lib.mjs';
const sql = bd();
const o = await login('owner@sigma.pe');
const pre = await http(o, 'GET', '/configuracion-espacio/presets');
console.log('presets', JSON.stringify(pre.datos).slice(0, 300));
for (const [cod, nombre] of [['QAHT25', 'QA Flags A'], ['QAHT25B', 'QA Flags B']]) {
  const [ya] = await sql`SELECT id FROM programas WHERE codigo=${cod}`;
  if (ya) { console.log(cod, 'ya existe'); continue; }
  const r = await http(o, 'POST', '/programas', { nombre, codigo: cod, presetFicha: 'sm' });
  console.log(cod, r.status, r.status >= 300 ? JSON.stringify(r.datos).slice(0, 200) : JSON.stringify(r.datos.copiado));
  for (const [n, rol] of [['admin', 'administrador'], ['sup', 'supervisor']]) {
    const u = await http(o, 'POST', '/usuarios', { nombres: 'QA ' + n, apellidos: cod, email: `${n}.${cod.toLowerCase()}@qa-ht25.example.com`, contrasena: CLAVE, rol, programa: cod });
    if (u.status >= 300) console.log('  usuario', n, u.status, JSON.stringify(u.datos).slice(0, 200));
  }
}
const mods = await sql`SELECT p.codigo, array_agg(pm.modulo_clave ORDER BY pm.modulo_clave) FILTER (WHERE pm.activo) a FROM programas p LEFT JOIN programa_modulos pm ON pm.programa_id=p.id WHERE p.codigo LIKE 'QAHT25%' GROUP BY 1`;
console.log(JSON.stringify(mods));
// reglas
const a = await http(o, 'PUT', '/configuracion-espacio/QAHT25/modulos', { activos: ['cronograma'] });
console.log('solo cronograma', a.status, JSON.stringify(a.datos).slice(0, 400));
const b = await http(o, 'PUT', '/configuracion-espacio/QAHT25/modulos', { activos: ['inicio', 'personal', 'subproyectos', 'cronograma'] });
console.log('con deps', b.status, JSON.stringify(b.datos).slice(0, 200));
const c = await http(o, 'PATCH', '/configuracion-espacio/QAHT25/modulos/personal', { activo: false });
console.log('apagar personal con cronograma', c.status, JSON.stringify(c.datos).slice(0, 400));
const d = await http(o, 'PUT', '/configuracion-espacio/QAHT25/modulos', { activos: [] });
console.log('vacío', d.status, JSON.stringify(d.datos).slice(0, 300));
await sql.end();
