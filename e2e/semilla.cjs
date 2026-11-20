/**
 * HT-52 · datos de la suite E2E en la base LOCAL. Se niega a correr contra otra máquina.
 *
 *   node semilla.cjs           crea, en SM y en CV, un proyecto E2E con su monitorista y su supervisor
 *   node semilla.cjs limpiar   borra todo lo creado (incluidas las fichas que generó la suite)
 *
 * La clave de los usuarios sale de E2E_CLAVE; no se guarda en el repositorio.
 * MINSUR no se siembra: sigue los flujos de SM y CV (decisión del 20/11/2026).
 *
 * En CI (HT-52-T03) corre dentro de la red de Compose con la imagen del backend:
 * E2E_BACKEND_DIR=/app y la DATABASE_URL fija de la demo (host «postgres»).
 */
const path = require('path');
const backend = process.env.E2E_BACKEND_DIR ?? path.resolve(__dirname, '..', 'backend');
const req = (m) => require(path.join(backend, 'node_modules', m));
try {
  req('dotenv').config({ path: path.join(backend, '.env'), quiet: true });
} catch {
  /* la imagen de producción no trae dotenv: la URL llega por el entorno */
}
const postgres = req('postgres');
const { hashSync } = req('bcrypt');

const ESPACIOS = ['SM', 'CV'];
const PREFIJO_PROYECTO = 'E2E HT-52';
const DOMINIO = '@e2e-ht52.test';
const SERIE_LUX = 'E2E-HT52-LUX-';
const TIPO_E2E = 'Creado por la suite E2E HT-52';
const usuariosDe = (esp) => [
  { email: `monitorista.${esp.toLowerCase()}${DOMINIO}`, rol: 'monitorista', nombres: 'Monitorista E2E', dni: esp === 'SM' ? '99520001' : '99520002' },
  { email: `supervisor.${esp.toLowerCase()}${DOMINIO}`, rol: 'supervisor', nombres: 'Supervisor E2E', dni: null },
  // Firma final de la cadena aprobada (F5 en CV): solo la hace este rol.
  ...(esp === 'CV'
    ? [{ email: `aprobador.cv${DOMINIO}`, rol: 'aprobador_firmante', nombres: 'Aprobador E2E', dni: null }]
    : []),
];

const url = new URL(process.env.DATABASE_URL);
// Local: solo localhost. Compose de demostración (HT-30): el host fijo «postgres»
// de runtime-env.cjs, que nunca apunta a la base real.
const compose = process.env.SIGMA_LOCAL_DEMO === 'true' && url.hostname === 'postgres';
if (!['localhost', '127.0.0.1'].includes(url.hostname) && !compose) {
  throw new Error('La siembra E2E solo corre contra la base local o la de Compose.');
}
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice() {} });

/** Borra filas que referencian a `tabla.id IN ids` siguiendo las FK (sin disparar triggers). */
async function borrarReferencias(tx, tabla, ids) {
  if (!ids.length) return;
  const refs = await tx`
    SELECT tc.table_name t, kcu.column_name c
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu USING (constraint_name, table_schema)
    JOIN information_schema.constraint_column_usage ccu USING (constraint_name, table_schema)
    WHERE tc.constraint_type = 'FOREIGN KEY' AND ccu.table_name = ${tabla}
      AND tc.table_schema = 'public' AND tc.table_name <> ${tabla}`;
  for (const { t, c } of refs) {
    await tx.unsafe(`DELETE FROM "${t}" WHERE "${c}" = ANY($1::uuid[])`, [ids]);
  }
}

async function limpiar() {
  const emails = ESPACIOS.flatMap((e) => usuariosDe(e).map((u) => u.email));
  await sql.begin(async (tx) => {
    await tx.unsafe('SET LOCAL session_replication_role = replica');
    const proyectos = (await tx`SELECT id FROM proyectos WHERE nombre LIKE ${PREFIJO_PROYECTO + '%'}`).map((r) => r.id);
    const usuarios = (await tx`SELECT id, personal_id FROM usuarios WHERE email IN ${tx(emails)}`);
    const idsUsuarios = usuarios.map((u) => u.id);
    const idsPersonal = usuarios.map((u) => u.personal_id).filter(Boolean);
    // Fichas del proyecto E2E y todo lo que cuelga de ellas.
    const fichas = proyectos.length
      ? (await tx`SELECT id FROM fichas_monitoreo WHERE proyecto_id IN ${tx(proyectos)}`).map((r) => r.id)
      : [];
    await borrarReferencias(tx, 'fichas_monitoreo', fichas);
    if (fichas.length) await tx`DELETE FROM fichas_monitoreo WHERE id IN ${tx(fichas)}`;
    const equipos = (await tx`SELECT id FROM equipos WHERE numero_serie LIKE ${SERIE_LUX + '%'}`).map((r) => r.id);
    await borrarReferencias(tx, 'equipos', equipos);
    if (equipos.length) await tx`DELETE FROM equipos WHERE id IN ${tx(equipos)}`;
    const tipos = (await tx`SELECT id FROM tipos_equipo WHERE descripcion = ${TIPO_E2E}`).map((r) => r.id);
    await borrarReferencias(tx, 'tipos_equipo', tipos);
    if (tipos.length) await tx`DELETE FROM tipos_equipo WHERE id IN ${tx(tipos)}`;
    await borrarReferencias(tx, 'proyectos', proyectos);
    if (proyectos.length) await tx`DELETE FROM proyectos WHERE id IN ${tx(proyectos)}`;
    await borrarReferencias(tx, 'usuarios', idsUsuarios);
    if (idsUsuarios.length) await tx`DELETE FROM usuarios WHERE id IN ${tx(idsUsuarios)}`;
    await borrarReferencias(tx, 'personal', idsPersonal);
    if (idsPersonal.length) await tx`DELETE FROM personal WHERE id IN ${tx(idsPersonal)}`;
  });
  const [quedan] = await sql`SELECT
    (SELECT count(*)::int FROM proyectos WHERE nombre LIKE ${PREFIJO_PROYECTO + '%'}) proyectos,
    (SELECT count(*)::int FROM usuarios WHERE email LIKE ${'%' + DOMINIO}) usuarios`;
  return quedan;
}

async function sembrar() {
  const clave = process.env.E2E_CLAVE;
  if (!clave || clave.length < 12) throw new Error('Falta E2E_CLAVE (mínimo 12 caracteres).');
  await limpiar();
  const hash = hashSync(clave, 10);
  const resumen = {};
  await sql.begin(async (tx) => {
    const roles = {};
    for (const r of await tx`SELECT id, nombre FROM roles WHERE nombre IN ('monitorista', 'supervisor', 'aprobador_firmante')`) roles[r.nombre] = r.id;
    for (const esp of ESPACIOS) {
      const [prog] = await tx`SELECT id, tenant_id FROM programas WHERE codigo = ${esp}`;
      if (!prog) throw new Error(`No existe el espacio ${esp} en la base local.`);
      const tenant = prog.tenant_id ?? prog.id;
      // Cliente y sede se toman de un proyecto existente del mismo espacio.
      const [ref] = await tx`SELECT cliente_id, sede_minera_id FROM proyectos WHERE programa_id = ${prog.id} ORDER BY created_at LIMIT 1`;
      if (!ref) throw new Error(`El espacio ${esp} no tiene ningún proyecto para tomar cliente y sede.`);
      const [proy] = await tx`
        INSERT INTO proyectos (nombre, cliente_id, sede_minera_id, fecha_inicio, fecha_fin, estado, programa_id, tenant_id)
        VALUES (${`${PREFIJO_PROYECTO} ${esp}`}, ${ref.cliente_id}, ${ref.sede_minera_id}, '2026-01-01', '2026-12-31', 'activo', ${prog.id}, ${tenant})
        RETURNING id`;
      resumen[esp] = { proyectoId: proy.id };
      // Luxómetro propio de la suite, calibrado y asignado al proyecto E2E: el
      // formulario de iluminación de SM no deja pasar a firmas sin él.
      let [tipoLux] = await tx`SELECT id FROM tipos_equipo WHERE programa_id = ${prog.id} AND nombre = 'Luxómetro' LIMIT 1`;
      if (!tipoLux && esp === 'SM') {
        // La semilla de Compose no trae tipos de equipo: se crea uno marcado como E2E.
        [tipoLux] = await tx`
          INSERT INTO tipos_equipo (nombre, descripcion, activo, programa_id, tenant_id)
          VALUES ('Luxómetro', ${TIPO_E2E}, true, ${prog.id}, ${tenant}) RETURNING id`;
      }
      if (tipoLux) {
        const [eq] = await tx`
          INSERT INTO equipos (tipo_equipo_id, numero_serie, nombre_modelo, marca, estado_calibracion,
            fecha_proxima_calibracion, estado_operatividad, ubicacion, proyecto_asignado_id, activo, programa_id, tenant_id)
          VALUES (${tipoLux.id}, ${SERIE_LUX + esp}, 'LX-E2E', 'E2E', 'vigente', '2027-12-31', 'operativo', 'CAMPO',
            ${proy.id}, true, ${prog.id}, ${tenant})
          RETURNING id`;
        await tx`
          INSERT INTO proyecto_equipos (proyecto_id, equipo_id, fecha_asignacion, tenant_id)
          VALUES (${proy.id}, ${eq.id}, '2026-01-01', ${tenant})`;
        resumen[esp].luxometro = SERIE_LUX + esp;
      }
      for (const u of usuariosDe(esp)) {
        let personalId = null;
        if (u.dni) {
          const [per] = await tx`
            INSERT INTO personal (dni, nombres, apellidos, programa_origen_id, tenant_id)
            VALUES (${u.dni}, ${u.nombres}, ${esp}, ${prog.id}, ${tenant}) RETURNING id`;
          personalId = per.id;
          await tx`
            INSERT INTO proyecto_personal (proyecto_id, personal_id, rol_en_proyecto, fecha_asignacion, tenant_id)
            VALUES (${proy.id}, ${personalId}, 'monitorista', '2026-01-01', ${tenant})`;
        }
        const [usr] = await tx`
          INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, activo, personal_id, programa_id)
          VALUES (${roles[u.rol]}, ${u.nombres}, ${esp}, ${u.email}, ${hash}, true, ${personalId}, ${prog.id})
          RETURNING id`;
        await tx`
          INSERT INTO usuario_programa_rol (usuario_id, programa_id, rol_id, activo, tenant_id)
          VALUES (${usr.id}, ${prog.id}, ${roles[u.rol]}, true, ${tenant})`;
        resumen[esp][u.rol] = u.email;
      }
    }
  });
  return resumen;
}

(async () => {
  const accion = process.argv[2] ?? 'sembrar';
  const salida = accion === 'limpiar' ? await limpiar() : await sembrar();
  console.log(JSON.stringify(salida, null, 2));
  await sql.end();
})().catch(async (e) => {
  console.error(e.message);
  await sql.end();
  process.exit(1);
});
