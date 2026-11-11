/**
 * Datos de QA de HT-92 en la base LOCAL. Se niega a correr contra otra máquina.
 *
 *   node sembrar.cjs          crea los espacios QA92A y QA92B con sus usuarios y lecturas
 *   node sembrar.cjs limpiar  los elimina y comprueba que no queda nada
 *
 * La clave de los usuarios de prueba sale de QA_HT92_CLAVE; no se guarda aquí.
 *
 * QA92A: detector QA-HT92-01 con O₂ el 2026-08-24, fondo 20.9 %vol y dos
 *        caídas bajo 19.5: 10:07:14 (se justifica) y 10:30:00 (desaparece
 *        a mitad de la prueba para ver el error en pantalla).
 * QA92B: otro espacio con una alarma en 10:45:00 que en QA92A no existe.
 */
const path = require('path');
const backend = path.resolve(__dirname, '..', '..', '..');
const req = (m) => require(path.join(backend, 'node_modules', m));
req('dotenv').config({ path: path.join(backend, '.env'), quiet: true });
const postgres = req('postgres');
const { hashSync } = req('bcrypt');

const ESPACIOS = ['QA92A', 'QA92B'];
const USUARIOS = [
  ['admin.a@qa92.test', 'administrador', 'QA92A'], // tiene campo.gases_configurar
  ['gabinete.a@qa92.test', 'gabinete', 'QA92A'], // ve la pantalla, no puede justificar
  ['admin.b@qa92.test', 'administrador', 'QA92B'],
];
const EQUIPO = 'QA-HT92-01';
const DIA = '2026-08-24';
const url = new URL(process.env.DATABASE_URL);
if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('Esta siembra solo corre en la base local.');
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice() {} });

async function limpiar() {
  const programas = await sql`SELECT id FROM programas WHERE codigo IN ${sql(ESPACIOS)}`;
  const ids = programas.map((p) => p.id);
  const emails = USUARIOS.map((u) => u[0]);
  await sql.begin(async (tx) => {
    const usuarios = (await tx`SELECT id FROM usuarios WHERE email IN ${tx(emails)}`).map((u) => u.id);
    if (usuarios.length) {
      await tx`DELETE FROM usuario_programa_rol WHERE usuario_id IN ${tx(usuarios)}`;
      await tx.unsafe(`SET LOCAL session_replication_role = replica`);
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
      await tx.unsafe(`SET LOCAL session_replication_role = replica`);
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
    (SELECT count(*)::int FROM programas WHERE codigo IN ${sql(ESPACIOS)}) programas,
    (SELECT count(*)::int FROM usuarios WHERE email IN ${sql(emails)}) usuarios,
    (SELECT count(*)::int FROM gas_lecturas WHERE equipo = ${EQUIPO}) lecturas,
    (SELECT count(*)::int FROM gas_alarma_justificaciones WHERE equipo = ${EQUIPO}) justificaciones`;
  console.log('Limpieza:', quedan);
}

/** Fondo de O₂ cada 5 min de 09:00 a 11:00 y caídas de 20 s en las horas dadas. */
function lecturas(caidas) {
  const filas = [];
  for (let m = 0; m <= 120; m += 5)
    filas.push([`${DIA} ${String(9 + Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00`, 20.9]);
  for (const hhmmss of caidas) {
    const t = Date.parse(`${DIA}T${hhmmss}Z`);
    const iso = (ms) => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
    filas.push([iso(t), 19.3], [iso(t + 10_000), 19.3], [iso(t + 20_000), 20.6]);
  }
  return filas;
}

async function sembrar() {
  const clave = process.env.QA_HT92_CLAVE;
  if (!clave) throw new Error('Falta QA_HT92_CLAVE.');
  await limpiar();
  const hash = hashSync(clave, 10);
  await sql.begin(async (tx) => {
    const id = {};
    for (const codigo of ESPACIOS) {
      const [p] = await tx`INSERT INTO programas (nombre, codigo) VALUES (${'QA HT-92 ' + codigo}, ${codigo}) RETURNING id, tenant_id`;
      id[codigo] = p.id;
      await tx`INSERT INTO organizaciones (id, nombre) VALUES (${p.tenant_id ?? p.id}, ${'QA HT-92 ' + codigo}) ON CONFLICT DO NOTHING`;
      await tx`INSERT INTO programa_modulos (programa_id, modulo_clave, activo) VALUES (${p.id}, 'analisis_datos', true)
        ON CONFLICT (programa_id, modulo_clave) DO UPDATE SET activo = true`;
    }
    const rol = {};
    for (const r of await tx`SELECT id, nombre FROM roles WHERE nombre IN ('administrador', 'gabinete')`) rol[r.nombre] = r.id;
    for (const codigo of ESPACIOS) for (const r of Object.values(rol))
      await tx`INSERT INTO programa_rol_modulos (programa_id, rol_id, modulo_clave, visible) VALUES (${id[codigo]}, ${r}, 'analisis_datos', true)
        ON CONFLICT (programa_id, rol_id, modulo_clave) DO UPDATE SET visible = true`;
    for (const [email, r, codigo] of USUARIOS) {
      const [u] = await tx`INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, activo, programa_id)
        VALUES (${rol[r]}, 'QA', 'HT-92', ${email}, ${hash}, true, ${id[codigo]}) RETURNING id`;
      await tx`INSERT INTO usuario_programa_rol (usuario_id, programa_id, rol_id, activo) VALUES (${u.id}, ${id[codigo]}, ${rol[r]}, true)`;
    }
    for (const [codigo, caidas] of [['QA92A', ['10:07:14', '10:30:00']], ['QA92B', ['10:45:00']]]) {
      const p = id[codigo];
      await tx`INSERT INTO gas_umbrales (programa_id, gas, unidad, limite_inferior, limite_superior) VALUES (${p}, 'O2', '%vol', 19.5, 23.5)
        ON CONFLICT DO NOTHING`;
      await tx`UPDATE gas_umbrales SET limite_inferior = 19.5, limite_superior = 23.5, evacuacion = NULL WHERE programa_id = ${p} AND gas = 'O2'`;
      const [imp] = await tx`INSERT INTO gas_importaciones (programa_id, nombre_archivo) VALUES (${p}, 'qa-ht92.xlsx') RETURNING id`;
      let n = 0;
      for (const [t, v] of lecturas(caidas))
        await tx`INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, fecha_local, valor, unidad, es_prueba, hash)
          VALUES (${p}, ${imp.id}, 'O2', ${EQUIPO}, ${t}::text::timestamp, ${v}, '%vol', false, ${`qa92e2e-${codigo}-${n++}`})`;
    }
  });
  console.log('Siembra de QA HT-92 lista en', url.pathname.slice(1));
}

(process.argv[2] === 'limpiar' ? limpiar() : sembrar())
  .then(() => sql.end())
  .catch(async (e) => {
    console.error(e.message);
    await sql.end();
    process.exit(1);
  });
