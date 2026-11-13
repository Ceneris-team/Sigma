/**
 * Datos de desarrollo de HU-08 en la base LOCAL (espacio QA08A).
 *   node sembrar-hu08.cjs          crea el espacio, el usuario y las jornadas
 *   node sembrar-hu08.cjs limpiar  los elimina
 * La clave del usuario sale de QA_HU08_CLAVE.
 */
const path = require('path');
const backend = 'C:/Users/COMERCIAL/Desktop/Proyectos/Plataforma_San_Martin/Plataforma_San_Martin/backend';
const req = (m) => require(path.join(backend, 'node_modules', m));
req('dotenv').config({ path: path.join(backend, '.env'), quiet: true });
const postgres = req('postgres');
const { hashSync } = req('bcrypt');

const ESPACIO = 'QA08A';
const EMAIL = 'lider.a@qa08.test';
const url = new URL(process.env.DATABASE_URL);
if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('Solo base local.');
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice() {} });

async function limpiar() {
  const ids = (await sql`SELECT id FROM programas WHERE codigo = ${ESPACIO}`).map((p) => p.id);
  await sql.begin(async (tx) => {
    await tx.unsafe(`SET LOCAL session_replication_role = replica`);
    const usuarios = (await tx`SELECT id FROM usuarios WHERE email = ${EMAIL}`).map((u) => u.id);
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
  console.log('Limpio');
}

async function sembrar() {
  const clave = process.env.QA_HU08_CLAVE;
  if (!clave) throw new Error('Falta QA_HU08_CLAVE.');
  await limpiar();
  await sql.begin(async (tx) => {
    const [p] = await tx`INSERT INTO programas (nombre, codigo) VALUES ('QA HU-08 veredicto', ${ESPACIO}) RETURNING id, tenant_id`;
    const tenant = p.tenant_id ?? p.id;
    await tx`INSERT INTO organizaciones (id, nombre) VALUES (${tenant}, 'QA HU-08') ON CONFLICT DO NOTHING`;
    await tx`INSERT INTO programa_modulos (programa_id, modulo_clave, activo) VALUES (${p.id}, 'analisis_datos', true)
      ON CONFLICT (programa_id, modulo_clave) DO UPDATE SET activo = true`;
    const [rol] = await tx`SELECT id FROM roles WHERE nombre = 'lider_proyecto'`;
    await tx`INSERT INTO programa_rol_modulos (programa_id, rol_id, modulo_clave, visible) VALUES (${p.id}, ${rol.id}, 'analisis_datos', true)
      ON CONFLICT (programa_id, rol_id, modulo_clave) DO UPDATE SET visible = true`;
    const [u] = await tx`INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, activo, programa_id)
      VALUES (${rol.id}, 'QA', 'HU-08', ${EMAIL}, ${hashSync(clave, 10)}, true, ${p.id}) RETURNING id`;
    await tx`INSERT INTO usuario_programa_rol (usuario_id, programa_id, rol_id, activo) VALUES (${u.id}, ${p.id}, ${rol.id}, true)`;
    const [imp] = await tx`INSERT INTO gas_importaciones (programa_id, nombre_archivo, tenant_id) VALUES (${p.id}, 'qa-hu08.xlsx', ${tenant}) RETURNING id`;
    await tx`INSERT INTO gas_umbrales (programa_id, gas, unidad, limite_inferior, limite_superior, evacuacion, stel, twa, fuente_norma)
      VALUES (${p.id}, 'H2S', 'ppm', NULL, 10, 15, 15, 10, 'SSOst0026 6.1.5.A'), (${p.id}, 'O2', '%vol', 19.5, 23.5, NULL, NULL, NULL, 'SSOst0026 6.1.5.A')
      ON CONFLICT DO NOTHING`;
    let n = 0;
    /** Lecturas cada 5 min desde las 08:00; `picos` = { indice: valor }. */
    const lecturas = async (equipo, dia, gas, base, cuantas, picos = {}, usuario = null) => {
      for (let i = 0; i < cuantas; i++) {
        const v = picos[i] ?? base;
        await tx`INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, fecha_local, valor, unidad, es_prueba, hash, usuario, tenant_id)
          VALUES (${p.id}, ${imp.id}, ${gas}, ${equipo}, ${dia}::timestamp + time '08:00' + ${i * 5} * interval '1 minute', ${v},
            ${gas === 'O2' ? '%vol' : 'ppm'}, false, ${'qa08' + String(n++).padStart(8, '0')}, ${usuario}, ${tenant})`;
      }
    };
    const registro = (equipo, fecha, monitorista) =>
      tx`INSERT INTO gas_registro_seguridad (programa_id, equipo, fecha, monitorista, tenant_id) VALUES (${p.id}, ${equipo}, ${fecha}, ${monitorista}, ${tenant})`;

    // 01/10: conforme (registro Ana) y con alarmas (usuario del export Luis).
    await lecturas('QA-0801', '2026-10-01', 'H2S', 1.2, 25, { 10: 3.4 });
    await lecturas('QA-0801', '2026-10-01', 'O2', 20.9, 25);
    await registro('QA-0801', '2026-10-01', 'Ana Torres');
    await lecturas('QA-0802', '2026-10-01', 'H2S', 2, 25, { 12: 12.5, 13: 11 }, 'Luis Rojas');
    await lecturas('QA-0802', '2026-10-01', 'O2', 20.8, 25, {}, 'Luis Rojas');
    // 02/10: no conforme (registro Ana) e incompleta (usuario Carlos).
    await lecturas('QA-0801', '2026-10-02', 'H2S', 2, 25, { 8: 9, 9: 17.8, 10: 12 });
    await lecturas('QA-0801', '2026-10-02', 'O2', 20.9, 25);
    await registro('QA-0801', '2026-10-02', 'Ana Torres');
    await lecturas('QA-0803', '2026-10-02', 'H2S', 0.5, 7, {}, 'Carlos Díaz');
    await lecturas('QA-0803', '2026-10-02', 'O2', 20.9, 25, {}, 'Carlos Díaz');
    // 03/10: el O₂ baja del límite inferior → con alarmas (Luis).
    await lecturas('QA-0802', '2026-10-03', 'H2S', 0.8, 25, {}, 'Luis Rojas');
    await lecturas('QA-0802', '2026-10-03', 'O2', 20.9, 25, { 6: 19.3 }, 'Luis Rojas');
    // 03/10: turno de 12 h a 6 ppm, sin alarma; el TWA ajustado (5 ppm) se supera.
    await lecturas('QA-0804', '2026-10-03', 'H2S', 6, 145, {}, 'Marta Quispe');
    await lecturas('QA-0804', '2026-10-03', 'O2', 20.9, 145, {}, 'Marta Quispe');
  });
  console.log('Sembrado', ESPACIO);
}

(process.argv[2] === 'limpiar' ? limpiar() : sembrar())
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => sql.end());
