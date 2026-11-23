import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { login, http, CLAVE } from './lib.mjs';
const req = createRequire('C:/Proyectos/Sigma/backend/package.json');
const postgres = req('postgres');
const sql = postgres('postgresql://qa@localhost:5435/sigma_hu47', { max: 1, onnotice() {} });
const UP = 'C:/Proyectos/Sigma/backend/uploads';
const poner = (ruta, texto) => { const f = UP + ruta.replace('/uploads', ''); mkdirSync(f.replace(/\/[^/]+$/, ''), { recursive: true }); writeFileSync(f, texto); };
const o = await login('owner@sigma.pe');
const progs = Object.fromEntries((await sql`SELECT codigo,id FROM programas WHERE codigo LIKE 'QAHU47%'`).map((p) => [p.codigo, p.id]));
for (const [codigo, nombre] of [['QAHU47C','QA Baja C'],['QAHU47D','QA Baja D']]) {
  if (!progs[codigo]) { const r = await http(o, 'POST', '/programas', { nombre, codigo }); progs[codigo] = r.datos.id; }
}
const usuarios = [['adminA','administrador','QAHU47A'],['supervisorA','supervisor','QAHU47A'],['adminB','administrador','QAHU47B'],['adminC','administrador','QAHU47C'],['adminD','administrador','QAHU47D']];
for (const [n, rol, programa] of usuarios) {
  const r = await http(o, 'POST', '/usuarios', { nombres: 'QA ' + n, apellidos: 'HU47', email: `${n.toLowerCase()}@qa-hu47.example.com`, contrasena: CLAVE, rol, programa });
  console.log('usuario', n, r.status, r.status >= 300 ? JSON.stringify(r.datos).slice(0, 200) : '');
}
const compartido = '/uploads/sustentos/QA_HU47_compartido.pdf';
poner(compartido, 'PDF compartido entre A y B');
for (const cod of ['QAHU47A','QAHU47B','QAHU47C','QAHU47D']) {
  const pid = progs[cod];
  const [c] = await sql`INSERT INTO clientes(razon_social,programa_id,tenant_id) VALUES (${'Cliente ' + cod},${pid},${pid}) RETURNING id`;
  const [s] = await sql`INSERT INTO sedes_mineras(nombre,programa_id,tenant_id) VALUES (${'Sede ' + cod},${pid},${pid}) RETURNING id`;
  const sus = `/uploads/sustentos/QA_HU47_${cod}_proyecto.pdf`; poner(sus, 'Sustento proyecto ' + cod);
  const aus = `/uploads/ausencias/QA_HU47_${cod}_ausencia.pdf`; poner(aus, 'Respaldo ausencia ' + cod);
  await sql`INSERT INTO proyectos(nombre,cliente_id,sede_minera_id,fecha_inicio,fecha_fin,sustento_doc_url,programa_id,tenant_id) VALUES (${'Proyecto ' + cod},${c.id},${s.id},'2026-01-01','2026-12-31',${sus},${pid},${pid})`;
  await sql`INSERT INTO proyectos(nombre,cliente_id,sede_minera_id,fecha_inicio,fecha_fin,sustento_doc_url,programa_id,tenant_id) VALUES (${'Proyecto compartido ' + cod},${c.id},${s.id},'2026-01-01','2026-12-31',${cod === 'QAHU47A' || cod === 'QAHU47B' ? compartido : null},${pid},${pid})`;
  const [p] = await sql`INSERT INTO personal(dni,nombres,apellidos,programa_origen_id,tenant_id) VALUES (${'7700' + cod.slice(-1).charCodeAt(0)},${'Persona ' + cod},'HU47',${pid},${pid}) RETURNING id`;
  await sql`INSERT INTO ausencias(personal_id,tipo,fecha_inicio,fecha_fin,documento_respaldo_url,tenant_id) VALUES (${p.id},'permiso','2026-05-01','2026-05-02',${aus},${pid})`;
}
// A: un adjunto referenciado en la base pero inexistente en disco; una ruta insegura
const A = progs.QAHU47A;
const [pa] = await sql`SELECT id FROM personal WHERE tenant_id=${A} LIMIT 1`;
await sql`INSERT INTO ausencias(personal_id,tipo,fecha_inicio,fecha_fin,documento_respaldo_url,tenant_id) VALUES (${pa.id},'permiso','2026-06-01','2026-06-02','/uploads/ausencias/QA_HU47_no_existe.pdf',${A})`;
await sql`INSERT INTO ausencias(personal_id,tipo,fecha_inicio,fecha_fin,documento_respaldo_url,tenant_id) VALUES (${pa.id},'permiso','2026-07-01','2026-07-02','/uploads/ausencias/../../.env',${A})`;
console.log(JSON.stringify(progs));
await sql.end();
