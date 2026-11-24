/**
 * Datos de QA de HU-22 en la base LOCAL. Se niega a correr contra otra máquina.
 *
 *   node sembrar.cjs          crea los espacios QA22A, QA22B y QA22C con sus usuarios
 *   node sembrar.cjs limpiar  los elimina y comprueba que no queda nada
 *
 * La clave de los usuarios de prueba sale de QA_HU22_CLAVE; no se guarda aquí.
 */
const path = require('path');
const backend = path.resolve(__dirname, '..', '..', '..');
const req = (m) => require(path.join(backend, 'node_modules', m));
req('dotenv').config({ path: path.join(backend, '.env'), quiet: true });
const postgres = req('postgres');
const { hashSync } = req('bcrypt');

const ESPACIOS = ['QA22A', 'QA22B', 'QA22C'];
const USUARIOS = [
  ['admin.a@qa22.test', 'administrador', 'QA22A'], // equipos: ver, crear, editar
  ['lider.a@qa22.test', 'lider_proyecto', 'QA22A'], // equipos: solo ver
  ['firma.a@qa22.test', 'aprobador_firmante', 'QA22A'], // sin permisos de equipos
  ['monitor.a@qa22.test', 'monitorista', 'QA22A'], // equipos: ver, sin revisar fichas
  ['admin.b@qa22.test', 'administrador', 'QA22B'], // espacio sin el módulo
  ['admin.c@qa22.test', 'administrador', 'QA22C'], // módulo oculto para el rol
];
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
  const quedan = await sql`SELECT
    (SELECT count(*)::int FROM programas WHERE codigo IN ${sql(ESPACIOS)}) programas,
    (SELECT count(*)::int FROM usuarios WHERE email IN ${sql(emails)}) usuarios`;
  console.log('Limpieza:', quedan[0]);
}

const dia = (d) => new Date(Date.now() - 5 * 3_600_000 + d * 86_400_000).toISOString().slice(0, 10);

async function sembrar() {
  const clave = process.env.QA_HU22_CLAVE;
  if (!clave) throw new Error('Falta QA_HU22_CLAVE.');
  await limpiar();
  const hash = hashSync(clave, 10);
  await sql.begin(async (tx) => {
    const id = {};
    for (const codigo of ESPACIOS) {
      const [p] = await tx`INSERT INTO programas (nombre, codigo) VALUES (${'QA HU-22 ' + codigo}, ${codigo}) RETURNING id, tenant_id`;
      id[codigo] = p.id;
      await tx`INSERT INTO organizaciones (id, nombre) VALUES (${p.tenant_id ?? p.id}, ${'QA HU-22 ' + codigo}) ON CONFLICT DO NOTHING`;
      await tx`INSERT INTO programa_modulos (programa_id, modulo_clave, activo)
        VALUES (${p.id}, 'analisis_datos', ${codigo !== 'QA22B'})
        ON CONFLICT (programa_id, modulo_clave) DO UPDATE SET activo = EXCLUDED.activo`;
    }
    const rol = {};
    for (const r of await tx`SELECT id, nombre FROM roles WHERE nombre IN ('administrador', 'lider_proyecto', 'aprobador_firmante', 'monitorista')`) rol[r.nombre] = r.id;
    // Visible en A y B: el 403 de QA22B sale del módulo inactivo, no de la visibilidad.
    for (const codigo of ['QA22A', 'QA22B']) for (const r of Object.values(rol)) {
      await tx`INSERT INTO programa_rol_modulos (programa_id, rol_id, modulo_clave, visible)
        VALUES (${id[codigo]}, ${r}, 'analisis_datos', true)
        ON CONFLICT (programa_id, rol_id, modulo_clave) DO UPDATE SET visible = true`;
    }
    await tx`INSERT INTO programa_rol_modulos (programa_id, rol_id, modulo_clave, visible)
      VALUES (${id.QA22C}, ${rol.administrador}, 'analisis_datos', false)
      ON CONFLICT (programa_id, rol_id, modulo_clave) DO UPDATE SET visible = false`;
    for (const [email, r, codigo] of USUARIOS) {
      const [u] = await tx`INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, activo, programa_id)
        VALUES (${rol[r]}, 'QA', 'HU-22', ${email}, ${hash}, true, ${id[codigo]}) RETURNING id`;
      await tx`INSERT INTO usuario_programa_rol (usuario_id, programa_id, rol_id, activo) VALUES (${u.id}, ${id[codigo]}, ${rol[r]}, true)`;
    }
    const a = id.QA22A;
    const [imp] = await tx`INSERT INTO gas_importaciones (programa_id, nombre_archivo) VALUES (${a}, 'qa-hu22.xlsx') RETURNING id`;
    await tx`INSERT INTO gas_umbrales (programa_id, gas, unidad, limite_inferior, limite_superior, evacuacion, stel, twa, fuente_norma)
      VALUES (${a}, 'H2S', 'ppm', NULL, 10, 15, 15, 10, 'SSOst0026 6.1.5.A') ON CONFLICT DO NOTHING`;
    let n = 0;
    const lecturas = async (equipo) => {
      for (let i = 0; i < 4; i++) {
        await tx`INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, fecha_local, valor, unidad, es_prueba, hash)
          VALUES (${a}, ${imp.id}, 'H2S', ${equipo}, ${'2026-10-01 08:00'}::timestamp + ${i * 5} * interval '1 minute', 1, 'ppm', false, ${'qa22e2e' + String(n++).padStart(8, '0')})`;
      }
    };
    const detector = (serie, cal, vence, bump = null) => tx`INSERT INTO gas_detectores (programa_id, serie, marca, modelo, fecha_calibracion, fecha_vencimiento, ultimo_bump)
      VALUES (${a}, ${serie}, 'Blackline', 'G7c', ${cal}, ${vence}, ${bump})`;
    await lecturas('QA-VENCIDO');
    await detector('QA-VENCIDO', dia(-400), dia(-30), `${dia(-40)} 07:15:00`);
    await lecturas('QA-VIGENTE');
    await detector('QA-VIGENTE', dia(-30), dia(300));
    await lecturas('QA-PORVENCER');
    await detector('QA-PORVENCER', dia(-340), dia(10));
    await lecturas('QA-SINCERT');
    await tx`INSERT INTO gas_detectores (programa_id, serie) VALUES (${a}, 'QA-SINCERT')`;
    await lecturas('QA-SINCERT2');
    await tx`INSERT INTO gas_detectores (programa_id, serie) VALUES (${a}, 'QA-SINCERT2')`;
  });
  console.log('Siembra de QA lista en', url.pathname.slice(1));
  // El API guarda los espacios en caché 60 s (ProgramaContextoService, CACHE_TTL_MS) y
  // esta siembra los crea directo en la base: sin esperar, el API no los reconoce y
  // responde 403 «Entra desde un espacio» (CP-055 falló así el 24/11).
  console.log('Esperando 61 s a que el API refresque su caché de espacios…');
  await new Promise((r) => setTimeout(r, 61_000));
  console.log('Listo para correr Playwright.');
}

(process.argv[2] === 'limpiar' ? limpiar() : sembrar())
  .then(() => sql.end())
  .catch(async (e) => {
    console.error(e.message);
    await sql.end();
    process.exit(1);
  });
