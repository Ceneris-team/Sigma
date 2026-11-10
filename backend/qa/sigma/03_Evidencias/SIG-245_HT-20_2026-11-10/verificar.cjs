// SIG-245 · HT-20: verificación independiente sobre la base local (lecturas + escrituras en transacciones que se revierten).
const { readFileSync, writeFileSync } = require('node:fs');
const env = readFileSync('C:/Proyectos/Sigma/backend/.env', 'utf8');
const sql = require('C:/Proyectos/Sigma/backend/node_modules/postgres')(env.match(/^DATABASE_URL=(.+)$/m)[1].trim(), { max: 1, onnotice: () => {} });
const manifiesto = [...readFileSync('C:/Proyectos/Sigma/backend/src/db/tenant-manifest.ts', 'utf8')
  .split('export const TABLAS_NEGOCIO')[1].split(']')[0].matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]);
class Revertir extends Error {}
async function intentar(nombre, fn) {
  try { await sql.begin(async (tx) => { await fn(tx); throw new Revertir(); }); }
  catch (e) { return e instanceof Revertir ? { caso: nombre, resultado: 'ACEPTADO (no esperado)' } : { caso: nombre, resultado: 'RECHAZADO', mensaje: e.message }; }
}
(async () => {
  const ev = {};
  // CA-1
  ev.ca1_columnas = await sql`select column_name, data_type, is_nullable, column_default from information_schema.columns where table_name = 'organizaciones' order by ordinal_position`;
  ev.ca1_restricciones = (await sql`select conname, pg_get_constraintdef(oid) def from pg_constraint where conrelid = 'organizaciones'::regclass`).map((r) => `${r.conname}: ${r.def}`);
  ev.ca1_filas = await sql`select o.id, o.nombre, o.plan, o.estado, o.configuracion, p.codigo, (p.tenant_id = p.id) as programa_igual_tenant from organizaciones o left join programas p on p.id = o.id order by o.nombre`;
  // CA-2: cada tabla del manifiesto
  const detalle = [];
  for (const t of manifiesto) {
    const [c] = await sql`select is_nullable from information_schema.columns where table_schema = 'public' and table_name = ${t} and column_name = 'tenant_id'`;
    const [i] = await sql`select count(*)::int n from pg_index x join pg_attribute a on a.attrelid = x.indrelid and a.attnum = x.indkey[0] where x.indrelid = ${t}::regclass and a.attname = 'tenant_id'`;
    const [f] = await sql`select count(*)::int n from pg_constraint where conrelid = ${t}::regclass and contype = 'f' and confrelid = 'organizaciones'::regclass`;
    const [n] = await sql.unsafe(`select count(*)::int filas, count(*) filter (where tenant_id is null)::int nulos from "${t}"`);
    detalle.push({ tabla: t, notNull: c?.is_nullable === 'NO', indice: i.n > 0, fkOrganizaciones: f.n > 0, filas: n.filas, nulos: n.nulos });
  }
  ev.ca2_tablas = manifiesto.length;
  ev.ca2_fallan = detalle.filter((d) => !d.notNull || !d.indice || !d.fkOrganizaciones || d.nulos > 0);
  ev.ca2_detalle = detalle;
  // Tablas con programa_id que no están en el manifiesto (posibles tablas de negocio sin tenant).
  ev.ca2_conProgramaIdFueraDelManifiesto = (await sql`select c.table_name, c.is_nullable,
      exists(select 1 from information_schema.columns t where t.table_name = c.table_name and t.column_name = 'tenant_id') as tiene_tenant
    from information_schema.columns c join information_schema.tables tb on tb.table_name = c.table_name and tb.table_schema = 'public' and tb.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'programa_id' order by 1`).filter((r) => !manifiesto.includes(r.table_name));
  // CA-3: distribución por organización
  ev.ca3_filasPorOrganizacion = await sql`select o.nombre, sum(x.n)::int filas from organizaciones o left join (
      select tenant_id, count(*) n from personal group by 1 union all select tenant_id, count(*) from equipos group by 1
      union all select tenant_id, count(*) from fichas_monitoreo group by 1 union all select tenant_id, count(*) from catalogo_opciones group by 1
      union all select tenant_id, count(*) from tipos_equipo group by 1) x on x.tenant_id = o.id group by o.nombre order by 1`;
  // CA-4: programa_id nulo en tablas de negocio
  const nulos = [];
  for (const t of manifiesto) {
    const [c] = await sql`select is_nullable from information_schema.columns where table_schema = 'public' and table_name = ${t} and column_name = 'programa_id'`;
    if (!c) continue;
    const [n] = await sql.unsafe(`select count(*)::int n from "${t}" where programa_id is null`);
    nulos.push({ tabla: t, programaIdNullable: c.is_nullable === 'YES', filasConProgramaNulo: n.n });
  }
  ev.ca4_programaId = { tablasConProgramaId: nulos.length, nullable: nulos.filter((x) => x.programaIdNullable).map((x) => x.tabla), conFilasNulas: nulos.filter((x) => x.filasConProgramaNulo > 0) };
  // Escrituras indebidas (se revierten siempre)
  const [minsur] = await sql`select id from organizaciones where nombre ilike 'Minsur%'`;
  const [sm] = await sql`select id from organizaciones where nombre ilike 'San Mart%'`;
  const [eqMinsur] = await sql`select id from equipos where tenant_id = ${minsur.id} limit 1`;
  ev.escrituras = [
    await intentar('Alta de tipo de equipo sin organización', (tx) => tx`insert into tipos_equipo (nombre) values ('QA-SIG245 sin tenant')`),
    await intentar('Alta con organización inexistente', (tx) => tx`insert into tipos_equipo (nombre, tenant_id, programa_id) values ('QA-SIG245 tenant falso', '00000000-0000-4000-8000-000000000000', '00000000-0000-4000-8000-000000000000')`),
    await intentar('Mover un equipo de Minsur a San Martín', (tx) => tx`update equipos set tenant_id = ${sm.id}, programa_id = ${sm.id} where id = ${eqMinsur.id}`),
    await intentar('Poner tenant_id NULL a un equipo', (tx) => tx`update equipos set tenant_id = null where id = ${eqMinsur.id}`),
    await intentar('Certificado de San Martín sobre un equipo de Minsur', (tx) => tx`insert into certificados_calibracion (equipo_id, tenant_id, numero_certificado, fecha_emision, fecha_vencimiento) values (${eqMinsur.id}, ${sm.id}, 'QA-SIG245', '2026-11-01', '2027-11-01')`),
  ];
  writeFileSync(process.argv[2], JSON.stringify(ev, null, 2));
  console.log(JSON.stringify({ ca1: ev.ca1_filas, ca2: { tablas: ev.ca2_tablas, fallan: ev.ca2_fallan }, fueraManifiesto: ev.ca2_conProgramaIdFueraDelManifiesto, ca3: ev.ca3_filasPorOrganizacion, ca4: ev.ca4_programaId, escrituras: ev.escrituras }, null, 1));
  await sql.end();
})().catch(async (e) => { console.error(e); await sql.end(); process.exit(1); });
