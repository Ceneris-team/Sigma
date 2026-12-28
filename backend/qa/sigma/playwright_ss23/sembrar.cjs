/**
 * SS-23 · HU-22: datos de QA en la base LOCAL. Se niega a correr contra otra máquina.
 *
 *   node sembrar.cjs          crea el espacio SS23A con su líder y la flota de prueba
 *   node sembrar.cjs limpiar  lo elimina y comprueba que no queda nada
 *
 * La clave del usuario de prueba sale de QA_SS23_CLAVE; no se guarda aquí.
 *
 * Flota sembrada en SS23A, día 2026-10-01 (el rango de la ronda):
 *   SS23-ALARMA     alarmas y tiempo fuera de límite
 *   SS23-SINREG     mediciones sin registro de seguridad
 *   SS23-VENCIDO    calibración vencida al último día del rango
 *   SS23-SINCERT    sin fila de inventario ni catálogo
 *   SS23-MULTI      alarmas + sin registro + calibración vencida
 *   SS23-LIMPIO     conforme
 *   SS23-PORVENCER  conforme, calibración «por vencer» (no es excepción)
 *   SS23-PARADO     inventario con calibración VENCIDA y sin lecturas (DEF-75)
 * Día 2026-10-05: solo SS23-LIMPIO, conforme → «ningún detector requiere atención».
 * Día 2026-11-01: sin lecturas → «no hay mediciones válidas».
 */
const path = require('path');
const backend = path.resolve(__dirname, '..', '..', '..');
const req = (m) => require(path.join(backend, 'node_modules', m));
req('dotenv').config({ path: path.join(backend, '.env'), quiet: true });
const postgres = req('postgres');
const { hashSync } = req('bcrypt');

const ESPACIOS = ['SS23A'];
const USUARIOS = [['lider.ss23@qa.test', 'lider_proyecto', 'SS23A']];
const url = new URL(process.env.DATABASE_URL);
if (!['localhost', '127.0.0.1'].includes(url.hostname))
  throw new Error('Esta siembra solo corre en la base local.');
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
  console.log('Limpieza SS-23:', quedan[0]);
}

async function sembrar() {
  const clave = process.env.QA_SS23_CLAVE;
  if (!clave) throw new Error('Falta QA_SS23_CLAVE.');
  await limpiar();
  const hash = hashSync(clave, 10);
  await sql.begin(async (tx) => {
    const [p] = await tx`INSERT INTO programas (nombre, codigo) VALUES ('QA SS-23 HU-22', 'SS23A') RETURNING id, tenant_id`;
    const a = p.id;
    await tx`INSERT INTO organizaciones (id, nombre) VALUES (${p.tenant_id ?? a}, 'QA SS-23') ON CONFLICT DO NOTHING`;
    await tx`INSERT INTO programa_modulos (programa_id, modulo_clave, activo) VALUES (${a}, 'analisis_datos', true)
      ON CONFLICT (programa_id, modulo_clave) DO UPDATE SET activo = true`;
    const rol = {};
    for (const r of await tx`SELECT id, nombre FROM roles WHERE nombre IN ('lider_proyecto', 'monitorista')`) rol[r.nombre] = r.id;
    for (const r of Object.values(rol)) {
      await tx`INSERT INTO programa_rol_modulos (programa_id, rol_id, modulo_clave, visible) VALUES (${a}, ${r}, 'analisis_datos', true)
        ON CONFLICT (programa_id, rol_id, modulo_clave) DO UPDATE SET visible = true`;
    }
    for (const [email, r, _c] of USUARIOS) {
      const [u] = await tx`INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, activo, programa_id)
        VALUES (${rol[r]}, 'QA', 'SS-23', ${email}, ${hash}, true, ${a}) RETURNING id`;
      await tx`INSERT INTO usuario_programa_rol (usuario_id, programa_id, rol_id, activo) VALUES (${u.id}, ${a}, ${rol[r]}, true)`;
    }
    const [imp] = await tx`INSERT INTO gas_importaciones (programa_id, nombre_archivo) VALUES (${a}, 'qa-ss23.xlsx') RETURNING id`;
    const [tipo] = await tx`INSERT INTO tipos_equipo (nombre, programa_id) VALUES ('Detector QA SS-23', ${a}) RETURNING id`;
    await tx`INSERT INTO gas_umbrales (programa_id, gas, unidad, limite_inferior, limite_superior, evacuacion, stel, twa, fuente_norma)
      VALUES (${a}, 'H2S', 'ppm', NULL, 10, 15, 15, 10, 'SSOst0026 6.1.5.A'),
             (${a}, 'O2', '%', 19.5, 23.5, NULL, NULL, NULL, 'SSOst0026 6.1.5.A')
      ON CONFLICT DO NOTHING`;

    let n = 0;
    const lecturas = async (equipo, valores, gas = 'H2S', dia = '2026-10-01') => {
      for (const [i, v] of valores.entries())
        await tx`INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, fecha_local, valor, unidad, es_prueba, hash)
          VALUES (${a}, ${imp.id}, ${gas}, ${equipo}, ${dia}::timestamp + time '08:00' + ${i * 5} * interval '1 minute',
                  ${v}, ${gas === 'O2' ? '%' : 'ppm'}, false, ${'qass23' + String(n++).padStart(8, '0')})`;
    };
    const inventario = (serie, estado, fecha) =>
      tx`INSERT INTO equipos (tipo_equipo_id, numero_serie, estado_calibracion, fecha_proxima_calibracion, programa_id)
        VALUES (${tipo.id}, ${serie}, ${estado}::estado_calibracion, ${fecha}, ${a})`;
    const jornada = (equipo, fecha = '2026-10-01') =>
      tx`INSERT INTO gas_registro_seguridad (programa_id, equipo, fecha) VALUES (${a}, ${equipo}, ${fecha})`;

    // Alarmas y tiempo fuera de límite.
    await lecturas('SS23-ALARMA', [1, 12, 12, 12, 1, 12, 1]);
    await inventario('SS23-ALARMA', 'vigente', '2027-06-30');
    await jornada('SS23-ALARMA');
    // Mediciones sin registro de seguridad.
    await lecturas('SS23-SINREG', [1, 1, 1, 1]);
    await inventario('SS23-SINREG', 'vigente', '2027-06-30');
    // Calibración vencida frente al último día del rango.
    await lecturas('SS23-VENCIDO', [1, 1, 1, 1]);
    await inventario('SS23-VENCIDO', 'vigente', '2026-09-01');
    await jornada('SS23-VENCIDO');
    // Sin inventario ni catálogo.
    await lecturas('SS23-SINCERT', [1, 1, 1, 1]);
    await jornada('SS23-SINCERT');
    // Varias condiciones a la vez.
    await lecturas('SS23-MULTI', [14, 14, 14, 1, 14]);
    await inventario('SS23-MULTI', 'vigente', '2026-08-15');
    // Conformes.
    await lecturas('SS23-LIMPIO', [1, 1, 1, 1]);
    await inventario('SS23-LIMPIO', 'vigente', '2027-06-30');
    await jornada('SS23-LIMPIO');
    await lecturas('SS23-PORVENCER', [1, 1, 1, 1]);
    await inventario('SS23-PORVENCER', 'por_vencer', '2026-10-20');
    await jornada('SS23-PORVENCER');
    // DEF-75: detector registrado en el catálogo del módulo, con el certificado
    // VENCIDO y sin ninguna lectura en el periodo.
    await inventario('SS23-PARADO', 'vencida', '2026-07-01');
    await tx`INSERT INTO gas_detectores (programa_id, serie, marca, modelo, fecha_calibracion, fecha_vencimiento, tenant_id)
      VALUES (${a}, 'SS23-PARADO', 'Blackline', 'G7c', '2025-07-01', '2026-07-01', ${p.tenant_id ?? a})`;
    // Día conforme completo, para el mensaje de flota sin excepciones.
    await lecturas('SS23-LIMPIO', [1, 1, 1, 1], 'H2S', '2026-10-05');
    await jornada('SS23-LIMPIO', '2026-10-05');
  });
  console.log('Siembra SS-23 lista en', url.pathname.slice(1));
}

(process.argv[2] === 'limpiar' ? limpiar() : sembrar())
  .then(() => sql.end())
  .catch(async (e) => {
    console.error(e.message);
    await sql.end();
    process.exit(1);
  });
