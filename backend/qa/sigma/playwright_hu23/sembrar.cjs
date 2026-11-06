/**
 * Datos de QA de HU-23 en la base LOCAL. Se niega a correr contra otra máquina.
 *
 *   node sembrar.cjs          crea los espacios QA23A, QA23B y QA23C con sus usuarios
 *   node sembrar.cjs limpiar  los elimina y comprueba que no queda nada
 *
 * La clave de los usuarios de prueba sale de QA_HU23_CLAVE; no se guarda aquí.
 */
const path = require('path');
const backend = path.resolve(__dirname, '..', '..', '..');
const req = (m) => require(path.join(backend, 'node_modules', m));
req('dotenv').config({ path: path.join(backend, '.env'), quiet: true });
const postgres = req('postgres');
const { hashSync } = req('bcrypt');

const ESPACIOS = ['QA23A', 'QA23B', 'QA23C'];
const USUARIOS = [
  ['lider.a@qa23.test', 'lider_proyecto', 'QA23A'],
  ['monitor.a@qa23.test', 'monitorista', 'QA23A'],
  ['lider.b@qa23.test', 'lider_proyecto', 'QA23B'],
  ['lider.c@qa23.test', 'lider_proyecto', 'QA23C'],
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

async function sembrar() {
  const clave = process.env.QA_HU23_CLAVE;
  if (!clave) throw new Error('Falta QA_HU23_CLAVE.');
  await limpiar();
  const hash = hashSync(clave, 10);
  await sql.begin(async (tx) => {
    const id = {};
    for (const codigo of ESPACIOS) {
      const [p] = await tx`INSERT INTO programas (nombre, codigo) VALUES (${'QA HU-23 ' + codigo}, ${codigo}) RETURNING id, tenant_id`;
      id[codigo] = p.id;
      await tx`INSERT INTO organizaciones (id, nombre) VALUES (${p.tenant_id ?? p.id}, ${'QA HU-23 ' + codigo}) ON CONFLICT DO NOTHING`;
      await tx`INSERT INTO programa_modulos (programa_id, modulo_clave, activo)
        VALUES (${p.id}, 'analisis_datos', ${codigo !== 'QA23B'})
        ON CONFLICT (programa_id, modulo_clave) DO UPDATE SET activo = EXCLUDED.activo`;
    }
    const rol = {};
    for (const r of await tx`SELECT id, nombre FROM roles WHERE nombre IN ('lider_proyecto', 'monitorista')`) rol[r.nombre] = r.id;
    // Visible en A y B: así el 403 del monitorista sale del permiso y el de B, del módulo.
    for (const codigo of ['QA23A', 'QA23B']) for (const r of Object.values(rol)) {
      await tx`INSERT INTO programa_rol_modulos (programa_id, rol_id, modulo_clave, visible)
        VALUES (${id[codigo]}, ${r}, 'analisis_datos', true)
        ON CONFLICT (programa_id, rol_id, modulo_clave) DO UPDATE SET visible = true`;
    }
    await tx`INSERT INTO programa_rol_modulos (programa_id, rol_id, modulo_clave, visible)
      VALUES (${id.QA23C}, ${rol.lider_proyecto}, 'analisis_datos', false)
      ON CONFLICT (programa_id, rol_id, modulo_clave) DO UPDATE SET visible = false`;
    for (const [email, r, codigo] of USUARIOS) {
      const [u] = await tx`INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, activo, programa_id)
        VALUES (${rol[r]}, 'QA', 'HU-23', ${email}, ${hash}, true, ${id[codigo]}) RETURNING id`;
      await tx`INSERT INTO usuario_programa_rol (usuario_id, programa_id, rol_id, activo) VALUES (${u.id}, ${id[codigo]}, ${rol[r]}, true)`;
    }
    const a = id.QA23A;
    const [imp] = await tx`INSERT INTO gas_importaciones (programa_id, nombre_archivo) VALUES (${a}, 'qa-hu23.xlsx') RETURNING id`;
    const [tipo] = await tx`INSERT INTO tipos_equipo (nombre, programa_id) VALUES ('Detector QA', ${a}) RETURNING id`;
    await tx`INSERT INTO gas_umbrales (programa_id, gas, unidad, limite_inferior, limite_superior, evacuacion, stel, twa, fuente_norma)
      VALUES (${a}, 'H2S', 'ppm', NULL, 10, 15, 15, 10, 'SSOst0026 6.1.5.A'), (${a}, 'O2', '%', 19.5, 23.5, NULL, NULL, NULL, 'SSOst0026 6.1.5.A')
      ON CONFLICT DO NOTHING`;
    let n = 0;
    const lecturas = async (equipo, valores, gas = 'H2S', dia = '2026-10-01') => {
      for (const [i, v] of valores.entries()) {
        await tx`INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, fecha_local, valor, unidad, es_prueba, hash)
          VALUES (${a}, ${imp.id}, ${gas}, ${equipo}, ${dia}::timestamp + time '08:00' + ${i * 5} * interval '1 minute', ${v}, ${gas === 'O2' ? '%' : 'ppm'}, false, ${'qa23e2e' + String(n++).padStart(8, '0')})`;
      }
    };
    const inventario = (serie, estado, fecha) => tx`INSERT INTO equipos (tipo_equipo_id, numero_serie, estado_calibracion, fecha_proxima_calibracion, programa_id)
      VALUES (${tipo.id}, ${serie}, ${estado}::estado_calibracion, ${fecha}, ${a})`;
    const jornada = (equipo, fecha = '2026-10-01') => tx`INSERT INTO gas_registro_seguridad (programa_id, equipo, fecha) VALUES (${a}, ${equipo}, ${fecha})`;
    // Alarmas en O₂ y H₂S: el gas con más alarmas es el que debe abrir la serie.
    await lecturas('QA-ALARMA', [1, 12, 12, 1, 12, 12, 1, 12, 1]);
    await lecturas('QA-ALARMA', [21, 21, 21, 21, 21, 21, 21, 21, 21], 'O2');
    await inventario('QA-ALARMA', 'vigente', '2026-12-31');
    await jornada('QA-ALARMA');
    await lecturas('QA-LIMPIO', [1, 1, 1, 1]);
    await inventario('QA-LIMPIO', 'vigente', '2026-12-31');
    await jornada('QA-LIMPIO');
    await lecturas('QA-PORVENCER', [1, 1, 1, 1]);
    await inventario('QA-PORVENCER', 'por_vencer', '2026-10-20');
    await jornada('QA-PORVENCER');
    await lecturas('QA-VENCIDO', [1, 1, 1, 1]);
    await inventario('QA-VENCIDO', 'vigente', '2026-09-01');
    await jornada('QA-VENCIDO');
    await lecturas('QA-SINCERT', [1, 1, 1, 1]);
    await jornada('QA-SINCERT');
    await lecturas('QA-SINREG', [1, 1, 1, 1]);
    await inventario('QA-SINREG', 'vigente', '2026-12-31');
    // Un día sin ninguna excepción, para el mensaje de flota limpia.
    await lecturas('QA-LIMPIO', [1, 1, 1, 1], 'H2S', '2026-10-05');
    await jornada('QA-LIMPIO', '2026-10-05');
  });
  console.log('Siembra de QA lista en', url.pathname.slice(1));
}

(process.argv[2] === 'limpiar' ? limpiar() : sembrar())
  .then(() => sql.end())
  .catch(async (e) => {
    console.error(e.message);
    await sql.end();
    process.exit(1);
  });
