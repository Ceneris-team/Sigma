/**
 * Datos de QA de HU-03 en la base LOCAL. Se niega a correr contra otra máquina.
 *
 *   node sembrar.cjs          crea los espacios QA03A, QA03B, QA03C y QA03D con sus usuarios
 *   node sembrar.cjs limpiar  los elimina y comprueba que no queda nada
 *
 * La clave de los usuarios de prueba sale de QA_HU03_CLAVE; no se guarda aquí.
 */
const path = require('path');
const backend = path.resolve(__dirname, '..', '..', '..');
const req = (m) => require(path.join(backend, 'node_modules', m));
req('dotenv').config({ path: path.join(backend, '.env'), quiet: true });
const postgres = req('postgres');
const { hashSync } = req('bcrypt');

const ESPACIOS = ['QA03A', 'QA03B', 'QA03C', 'QA03D'];
const USUARIOS = [
  ['gabinete.a@qa03.test', 'gabinete', 'QA03A'], // la persona de la HU
  ['admin.a@qa03.test', 'administrador', 'QA03A'],
  ['monitor.a@qa03.test', 'monitorista', 'QA03A'], // sin campo.fichas_revisar
  ['admin.b@qa03.test', 'administrador', 'QA03B'], // espacio sin el módulo
  ['admin.c@qa03.test', 'administrador', 'QA03C'], // módulo oculto para el rol
  ['admin.d@qa03.test', 'administrador', 'QA03D'], // otro espacio con el módulo activo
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
  const clave = process.env.QA_HU03_CLAVE;
  if (!clave) throw new Error('Falta QA_HU03_CLAVE.');
  await limpiar();
  const hash = hashSync(clave, 10);
  await sql.begin(async (tx) => {
    const id = {};
    for (const codigo of ESPACIOS) {
      const [p] = await tx`INSERT INTO programas (nombre, codigo) VALUES (${'QA HU-03 ' + codigo}, ${codigo}) RETURNING id, tenant_id`;
      id[codigo] = p.id;
      await tx`INSERT INTO organizaciones (id, nombre) VALUES (${p.tenant_id ?? p.id}, ${'QA HU-03 ' + codigo}) ON CONFLICT DO NOTHING`;
      await tx`INSERT INTO programa_modulos (programa_id, modulo_clave, activo)
        VALUES (${p.id}, 'analisis_datos', ${codigo !== 'QA03B'})
        ON CONFLICT (programa_id, modulo_clave) DO UPDATE SET activo = EXCLUDED.activo`;
    }
    const rol = {};
    for (const r of await tx`SELECT id, nombre FROM roles WHERE nombre IN ('administrador', 'gabinete', 'monitorista')`) rol[r.nombre] = r.id;
    for (const codigo of ['QA03A', 'QA03B', 'QA03D']) for (const r of Object.values(rol)) {
      await tx`INSERT INTO programa_rol_modulos (programa_id, rol_id, modulo_clave, visible)
        VALUES (${id[codigo]}, ${r}, 'analisis_datos', true)
        ON CONFLICT (programa_id, rol_id, modulo_clave) DO UPDATE SET visible = true`;
    }
    await tx`INSERT INTO programa_rol_modulos (programa_id, rol_id, modulo_clave, visible)
      VALUES (${id.QA03C}, ${rol.administrador}, 'analisis_datos', false)
      ON CONFLICT (programa_id, rol_id, modulo_clave) DO UPDATE SET visible = false`;
    for (const [email, r, codigo] of USUARIOS) {
      const [u] = await tx`INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, activo, programa_id)
        VALUES (${rol[r]}, 'QA', 'HU-03', ${email}, ${hash}, true, ${id[codigo]}) RETURNING id`;
      await tx`INSERT INTO usuario_programa_rol (usuario_id, programa_id, rol_id, activo) VALUES (${u.id}, ${id[codigo]}, ${rol[r]}, true)`;
    }
    const tipo = async (programa, nombre) => (await tx`INSERT INTO tipos_equipo (nombre, programa_id) VALUES (${nombre}, ${programa}) RETURNING id`)[0].id;
    const a = id.QA03A;
    const detector = await tipo(a, 'Detector de gases');
    const otro = await tipo(a, 'Bomba de muestreo');
    const equipo = (serie, marca, activo = true, t = detector, p = a, modelo = null) =>
      tx`INSERT INTO equipos (tipo_equipo_id, programa_id, numero_serie, marca, nombre_modelo, activo) VALUES (${t}, ${p}, ${serie}, ${marca}, ${modelo}, ${activo})`;
    await equipo('CW-100', 'Crowcon', true, detector, a, 'Gas-Pro');
    await equipo('CW-200', 'Crowcon', true, detector, a, 'Gas-Pro');
    await equipo('CW-INACT', 'Crowcon', false);
    await equipo('BL-100', 'Blackline');
    await equipo('BL-200', 'Blackline');
    await equipo('BL-INACT', 'Blackline', false);
    await equipo('BL-MARCA', 'Crowcon');
    await equipo('BOMBA-1', 'Gilian', true, otro);
    const d = await tipo(id.QA03D, 'Detector de gases');
    await equipo('CW-AJENO', 'Crowcon', true, d, id.QA03D);
    await equipo('BL-COMPARTIDA', 'Blackline', true, d, id.QA03D);
    await tx`INSERT INTO gas_detectores (programa_id, serie, marca, modelo) VALUES (${a}, 'H22-BL', 'Blackline', 'G7c')`;
    await tx`INSERT INTO gas_detectores (programa_id, serie, marca, modelo) VALUES (${a}, 'H22-CW', 'Crowcon', 'Gas-Pro')`;
    const [imp] = await tx`INSERT INTO gas_importaciones (programa_id, nombre_archivo) VALUES (${a}, 'qa-hu03.xlsx') RETURNING id`;
    for (let i = 0; i < 4; i++) await tx`INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, fecha_local, valor, unidad, es_prueba, hash)
      VALUES (${a}, ${imp.id}, 'H2S', 'BL-100', ${'2026-10-01 08:00'}::timestamp + ${i * 5} * interval '1 minute', 1, 'ppm', false, ${'qa03e2e' + i})`;
  });
  console.log('Siembra de QA lista en', url.pathname.slice(1));
  // El API guarda los espacios en caché 60 s (ProgramaContextoService, CACHE_TTL_MS) y
  // esta siembra los crea directo en la base: sin esperar, responde 403 «Entra desde un espacio».
  console.log('Esperando 61 s a que el API refresque su caché de espacios…');
  await new Promise((r) => setTimeout(r, 61_000));
  console.log('Listo para correr Playwright.');
}

(process.argv[2] === 'limpiar' ? limpiar() : sembrar())
  .then(() => sql.end())
  .catch(async (e) => { console.error(e.message); await sql.end(); process.exit(1); });
