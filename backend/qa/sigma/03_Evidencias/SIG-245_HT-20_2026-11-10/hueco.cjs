const { readFileSync, writeFileSync } = require('node:fs');
const env = readFileSync('C:/Proyectos/Sigma/backend/.env', 'utf8');
const sql = require('C:/Proyectos/Sigma/backend/node_modules/postgres')(env.match(/^DATABASE_URL=(.+)$/m)[1].trim(), { max: 1, onnotice: () => {} });
class Revertir extends Error {}
(async () => {
  const [minsur] = await sql`select id from organizaciones where nombre ilike 'Minsur%'`;
  const [sm] = await sql`select id from organizaciones where nombre ilike 'San Mart%'`;
  const [imp] = await sql`select id from gas_importaciones where tenant_id = ${minsur.id} limit 1`;
  const fks = await sql`select conname, pg_get_constraintdef(oid) def from pg_constraint where conrelid = 'gas_archivos_originales'::regclass and contype = 'f'`;
  const r = { importacionMinsur: imp?.id, fks: fks.map((f) => `${f.conname}: ${f.def}`) };
  try {
    await sql.begin(async (tx) => {
      await tx`insert into gas_archivos_originales (id, importacion_id, programa_id, nombre_archivo, tipo_mime, contenido, sha256, tamano_bytes)
        values (gen_random_uuid(), ${imp.id}, ${sm.id}, 'QA_SIG-245_cruce.csv', 'text/csv', ${Buffer.from('x')}, ${'0'.repeat(64)}, 1)`;
      const [v] = await tx`select o.programa_id = ${sm.id} as original_de_sm, i.tenant_id = ${minsur.id} as importacion_de_minsur from gas_archivos_originales o join gas_importaciones i on i.id = o.importacion_id where o.nombre_archivo = 'QA_SIG-245_cruce.csv'`;
      r.cruce = { resultado: 'ACEPTADO', ...v };
      throw new Revertir();
    });
  } catch (e) { if (!(e instanceof Revertir)) r.cruce = { resultado: 'RECHAZADO', mensaje: e.message }; }
  r.revertido = (await sql`select count(*)::int n from gas_archivos_originales where nombre_archivo = 'QA_SIG-245_cruce.csv'`)[0].n === 0;
  writeFileSync(process.argv[2], JSON.stringify(r, null, 2)); console.log(JSON.stringify(r, null, 1)); await sql.end();
})().catch(async (e) => { console.error(e.message); await sql.end(); process.exit(1); });
