/**
 * Datos de QA de HT-88 (SIG-818) en la base LOCAL. Se niega a correr contra otra máquina.
 *
 *   node sembrar.cjs          crea el espacio QA88A con su administrador y el O₂ sembrado
 *   node sembrar.cjs limpiar  lo elimina todo (espacio, usuario, equipos, lecturas) y lo comprueba
 *
 * La clave del usuario de prueba sale de QA_HT88_CLAVE; no se guarda aquí.
 * El espacio nace vacío: las lecturas las sube la propia prueba desde la pantalla.
 */
const path = require('path');
const backend = path.resolve(__dirname, '..', '..', '..');
const req = (m) => require(path.join(backend, 'node_modules', m));
req('dotenv').config({ path: path.join(backend, '.env'), quiet: true });
const postgres = req('postgres');
const { hashSync } = req('bcrypt');

const ESPACIO = 'QA88A';
const USUARIO = 'admin.a@qa88.test';
const url = new URL(process.env.DATABASE_URL);
if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('Esta siembra solo corre en la base local.');
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice() {} });

async function limpiar() {
  const ids = (await sql`SELECT id FROM programas WHERE codigo = ${ESPACIO}`).map((p) => p.id);
  await sql.begin(async (tx) => {
    const usuarios = (await tx`SELECT id FROM usuarios WHERE email = ${USUARIO}`).map((u) => u.id);
    await tx.unsafe(`SET LOCAL session_replication_role = replica`);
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
    if (ids.length) {
      for (const { t } of await tx`
        SELECT table_name t FROM information_schema.columns
        WHERE column_name = 'programa_id' AND table_schema = 'public'
          AND table_name IN (SELECT table_name FROM information_schema.tables WHERE table_type = 'BASE TABLE' AND table_schema = 'public')`) {
        await tx.unsafe(`DELETE FROM "${t}" WHERE programa_id = ANY($1::uuid[])`, [ids]);
      }
      await tx`DELETE FROM programas WHERE id IN ${tx(ids)}`;
      await tx`DELETE FROM organizaciones WHERE id IN ${tx(ids)}`;
    }
  });
  const [quedan] = await sql`SELECT
    (SELECT count(*)::int FROM programas WHERE codigo = ${ESPACIO}) programas,
    (SELECT count(*)::int FROM usuarios WHERE email = ${USUARIO}) usuarios,
    (SELECT count(*)::int FROM equipos WHERE numero_serie IN ('BL-QA88', 'CW-QA88')) equipos,
    (SELECT count(*)::int FROM gas_lecturas WHERE equipo IN ('BL-QA88', 'CW-QA88', 'QA-SEMILLA')) lecturas`;
  console.log('Limpieza:', quedan);
}

async function sembrar() {
  const clave = process.env.QA_HT88_CLAVE;
  if (!clave) throw new Error('Falta QA_HT88_CLAVE.');
  await limpiar();
  await sql.begin(async (tx) => {
    const [p] = await tx`INSERT INTO programas (nombre, codigo) VALUES ('QA HT-88 QA88A', ${ESPACIO}) RETURNING id, tenant_id`;
    await tx`INSERT INTO organizaciones (id, nombre) VALUES (${p.tenant_id ?? p.id}, 'QA HT-88 QA88A') ON CONFLICT DO NOTHING`;
    await tx`INSERT INTO programa_modulos (programa_id, modulo_clave, activo) VALUES (${p.id}, 'analisis_datos', true)
      ON CONFLICT (programa_id, modulo_clave) DO UPDATE SET activo = true`;
    const [rol] = await tx`SELECT id FROM roles WHERE nombre = 'administrador'`;
    await tx`INSERT INTO programa_rol_modulos (programa_id, rol_id, modulo_clave, visible) VALUES (${p.id}, ${rol.id}, 'analisis_datos', true)
      ON CONFLICT (programa_id, rol_id, modulo_clave) DO UPDATE SET visible = true`;
    const [u] = await tx`INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, activo, programa_id)
      VALUES (${rol.id}, 'QA', 'HT-88', ${USUARIO}, ${hashSync(clave, 10)}, true, ${p.id}) RETURNING id`;
    await tx`INSERT INTO usuario_programa_rol (usuario_id, programa_id, rol_id, activo) VALUES (${u.id}, ${p.id}, ${rol.id}, true)`;
    // Límites del O₂ como los de SSOst0026, para que la importación cuente excedencias.
    await tx`INSERT INTO gas_umbrales (programa_id, gas, unidad, limite_inferior, limite_superior) VALUES (${p.id}, 'O2', '%vol', 19.5, 23.5)
      ON CONFLICT DO NOTHING`;
    // Una importación previa de otro equipo: con el espacio vacío la pantalla enseña
    // el asistente de primera importación en vez del botón «Subir archivos».
    const [imp] = await tx`INSERT INTO gas_importaciones (programa_id, nombre_archivo) VALUES (${p.id}, 'qa-ht88-semilla.xlsx') RETURNING id`;
    await tx`INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, fecha_local, valor, unidad, es_prueba, hash)
      VALUES (${p.id}, ${imp.id}, 'O2', 'QA-SEMILLA', '2026-08-01 06:00:00'::text::timestamp, 20.9, '%vol', false, 'qa88-semilla')`;
  });
  console.log('Siembra de QA HT-88 lista en', url.pathname.slice(1));
}

(process.argv[2] === 'limpiar' ? limpiar() : sembrar())
  .then(() => sql.end())
  .catch(async (e) => {
    console.error(e.message);
    await sql.end();
    process.exit(1);
  });
