/**
 * SIG-657 · Datos de QA de HU-40 en una base LOCAL (QA_HU40_DB). Se niega a correr contra otra máquina.
 *
 *   node sembrar.cjs          crea QA40A (admin y dos miembros) y QA40B (su admin)
 *   node sembrar.cjs limpiar  los elimina y comprueba que no queda nada
 *
 * La clave de los usuarios de prueba sale de QA_HU40_CLAVE; no se guarda aquí.
 */
const path = require('path');
const backend = path.resolve(__dirname, '..', '..', '..');
const req = (m) => require(path.join(backend, 'node_modules', m));
const postgres = req('postgres');
const { hashSync } = req('bcrypt');

const ESPACIOS = {
  QA40A: [
    ['admin@qa40.test', 'administrador', 'Ana', 'Admin QA40'],
    ['monitor@qa40.test', 'monitorista', 'Mario', 'Monitor QA40'],
    ['rebota@qa40.test', 'monitorista', 'Rita', 'Rebote QA40'],
  ],
  QA40B: [['admin-b@qa40.test', 'administrador', 'Bruno', 'Admin QA40B']],
};
const EMAILS = Object.values(ESPACIOS).flat().map((u) => u[0]);
if (!process.env.QA_HU40_DB) throw new Error('Falta QA_HU40_DB.');
const url = new URL(process.env.QA_HU40_DB);
if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('Esta siembra solo corre en la base local.');
const sql = postgres(process.env.QA_HU40_DB, { max: 1, onnotice() {} });

async function limpiar() {
  const codigos = Object.keys(ESPACIOS);
  await sql.begin(async (tx) => {
    await tx.unsafe('SET LOCAL session_replication_role = replica');
    const usuarios = (await tx`SELECT id FROM usuarios WHERE email IN ${tx(EMAILS)}`).map((u) => u.id);
    if (usuarios.length) {
      for (const { t, c } of await tx`
        SELECT tc.table_name t, kcu.column_name c FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage kcu USING (constraint_name, table_schema)
        JOIN information_schema.constraint_column_usage ccu USING (constraint_name, table_schema)
        WHERE tc.constraint_type = 'FOREIGN KEY' AND ccu.table_name = 'usuarios' AND tc.table_schema = 'public' AND tc.table_name <> 'usuarios'`) {
        await tx.unsafe(`DELETE FROM "${t}" WHERE "${c}" = ANY($1::uuid[])`, [usuarios]);
      }
      await tx`DELETE FROM usuarios WHERE id IN ${tx(usuarios)}`;
    }
    for (const p of await tx`SELECT id, tenant_id FROM programas WHERE codigo IN ${tx(codigos)}`) {
      const tenant = p.tenant_id ?? p.id;
      for (const { t } of await tx`
        SELECT table_name t FROM information_schema.columns
        WHERE column_name = 'tenant_id' AND table_schema = 'public' AND table_name NOT IN ('programas')
          AND table_name IN (SELECT table_name FROM information_schema.tables WHERE table_type = 'BASE TABLE' AND table_schema = 'public')`) {
        await tx.unsafe(`DELETE FROM "${t}" WHERE tenant_id = $1`, [tenant]);
      }
      for (const { t } of await tx`
        SELECT table_name t FROM information_schema.columns
        WHERE column_name = 'programa_id' AND table_schema = 'public'
          AND table_name IN (SELECT table_name FROM information_schema.tables WHERE table_type = 'BASE TABLE' AND table_schema = 'public')`) {
        await tx.unsafe(`DELETE FROM "${t}" WHERE programa_id = $1`, [p.id]);
      }
      await tx`DELETE FROM programas WHERE id = ${p.id}`;
      await tx`DELETE FROM organizaciones WHERE id = ${tenant}`;
    }
  });
  const [q] = await sql`SELECT
    (SELECT count(*)::int FROM programas WHERE codigo IN ${sql(codigos)}) programas,
    (SELECT count(*)::int FROM usuarios WHERE email IN ${sql(EMAILS)}) usuarios`;
  console.log('Limpieza:', q);
}

async function sembrar() {
  const clave = process.env.QA_HU40_CLAVE;
  if (!clave) throw new Error('Falta QA_HU40_CLAVE.');
  await limpiar();
  const hash = hashSync(clave, 10);
  const salida = {};
  await sql.begin(async (tx) => {
    const rol = {};
    for (const r of await tx`SELECT id, nombre FROM roles WHERE nombre IN ('administrador', 'monitorista')`) rol[r.nombre] = r.id;
    for (const [codigo, usuarios] of Object.entries(ESPACIOS)) {
      const [p] = await tx`INSERT INTO programas (nombre, codigo) VALUES (${'QA HU-40 ' + codigo.slice(-1)}, ${codigo}) RETURNING id, tenant_id`;
      const tenant = p.tenant_id ?? p.id;
      await tx`INSERT INTO organizaciones (id, nombre) VALUES (${tenant}, ${'Organización QA40' + codigo.slice(-1)}) ON CONFLICT DO NOTHING`;
      await tx`INSERT INTO programa_modulos (programa_id, modulo_clave, activo) VALUES (${p.id}, 'campo', true)
        ON CONFLICT (programa_id, modulo_clave) DO UPDATE SET activo = true`;
      for (const r of Object.values(rol)) {
        await tx`INSERT INTO programa_rol_modulos (programa_id, rol_id, modulo_clave, visible) VALUES (${p.id}, ${r}, 'campo', true)
          ON CONFLICT (programa_id, rol_id, modulo_clave) DO UPDATE SET visible = true`;
      }
      for (const [email, r, nombres, apellidos] of usuarios) {
        const [u] = await tx`INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, activo, programa_id)
          VALUES (${rol[r]}, ${nombres}, ${apellidos}, ${email}, ${hash}, true, ${p.id}) RETURNING id`;
        await tx`INSERT INTO usuario_programa_rol (usuario_id, programa_id, rol_id, activo) VALUES (${u.id}, ${p.id}, ${rol[r]}, true)`;
      }
      salida[codigo] = tenant;
    }
  });
  console.log('Sembrado:', JSON.stringify(salida));
}

(process.argv[2] === 'limpiar' ? limpiar() : sembrar())
  .catch((e) => { console.error(e.message); process.exitCode = 1; })
  .finally(() => sql.end());
