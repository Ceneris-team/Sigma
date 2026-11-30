/** SS-15 / HU-08. Consulta por defecto; --apply confirma el traslado CV -> MINSUR. */
import 'dotenv/config';
import postgres from 'postgres';
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
if (args.some((a) => !['--check', '--apply'].includes(a)) || args.length > 1) {
  throw new Error('Uso: node scripts/habilitar-minsur-gases.mjs [--check|--apply]');
}
const databaseUrl = process.env.DATABASE_URL_ADMIN || process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('Falta DATABASE_URL_ADMIN o DATABASE_URL.');
const tablas = [
  'gas_importaciones', 'gas_lecturas', 'gas_umbrales', 'gas_detectores',
  'gas_registro_seguridad', 'gas_justificaciones', 'gas_alarma_justificaciones',
  'gas_analisis_ia', 'gas_archivos_originales',
];
const sql = postgres(databaseUrl, { max: 1, connect_timeout: 10 });

async function estado(tx) {
  const espacios = await tx`
    SELECT p.id, p.codigo, p.es_demo, p.activo,
           COALESCE(m.activo, false) AS gases_habilitado
    FROM programas p LEFT JOIN programa_modulos m
      ON m.programa_id = p.id AND m.modulo_clave = 'analisis_datos'
    WHERE p.codigo IN ('CV', 'MINSUR') ORDER BY p.codigo
  `;
  const filas = {};
  for (const tabla of tablas) {
    filas[tabla] = await tx`
      SELECT p.codigo, count(*)::int AS cantidad FROM ${tx(tabla)} g
      JOIN programas p ON p.id = g.programa_id
      WHERE p.codigo IN ('CV', 'MINSUR') GROUP BY p.codigo ORDER BY p.codigo
    `;
  }
  return { espacios, filas };
}

try {
  const requeridas = ['programas', 'organizaciones', 'programa_modulos',
    'programa_rol_modulos', 'roles', 'roles_permisos', 'permisos',
    'gas_lectura_fuentes', ...tablas];
  const faltantes = [];
  for (const tabla of requeridas) {
    const [fila] = await sql`SELECT to_regclass(${tabla})::text AS relacion`;
    if (!fila.relacion) faltantes.push(tabla);
  }
  if (faltantes.length) {
    const [contexto] = await sql`SELECT current_database() AS base, current_schema() AS esquema`;
    throw new Error(
      `Base ${contexto.base}, esquema ${contexto.esquema}: faltan ${faltantes.join(', ')}. ` +
      'Verifica DATABASE_URL y search_path. Si es la base de pruebas correcta, respáldala y ejecuta npm run db:migrate antes de habilitar Minsur. No crees estas tablas manualmente.',
    );
  }
  const [cuenta] = await sql`SELECT rolsuper OR rolbypassrls AS puede FROM pg_roles WHERE rolname = current_user`;
  if (!cuenta?.puede) {
    throw new Error('Usa una cuenta de migraciones con BYPASSRLS; una cuenta de aplicación no puede verificar ambos espacios.');
  }
  if (!args.includes('--apply')) {
    await sql.begin('read only', async (tx) => {
      console.log(JSON.stringify({ modo: 'consulta', ...(await estado(tx)) }, null, 2));
    });
  } else {
    const resultado = await sql.begin(async (tx) => {
      await tx`SET LOCAL lock_timeout = '10s'`;
      await tx`SELECT pg_advisory_xact_lock(hashtext('ss15_minsur_gases'))`;
      // Bloquear importaciones concurrentes antes de copiar y retirar el origen.
      await tx.unsafe(`LOCK TABLE programas, programa_modulos, ${tablas.join(', ')}, gas_lectura_fuentes IN SHARE ROW EXCLUSIVE MODE`);
      const antes = await estado(tx);
      const duplicados = await tx`SELECT codigo FROM programas WHERE codigo IN ('CV','MINSUR') GROUP BY codigo HAVING count(*) > 1`;
      if (duplicados.length) throw new Error('Hay códigos de espacio duplicados; resolver antes del traslado.');
      let [minsur] = await tx`SELECT id, es_demo, activo FROM programas WHERE codigo = 'MINSUR'`;
      if (!minsur) {
        const [{ id }] = await tx`SELECT gen_random_uuid() AS id`;
        await tx`INSERT INTO organizaciones(id, nombre) VALUES (${id}, 'Minsur')`;
        [minsur] = await tx`
          INSERT INTO programas(id, tenant_id, nombre, codigo, es_demo, activo)
          VALUES (${id}, ${id}, 'Minsur', 'MINSUR', false, true)
          RETURNING id, es_demo, activo
        `;
      }
      if (minsur.es_demo || !minsur.activo) {
        throw new Error('MINSUR existe como demo o inactivo; revisar su estado antes de migrar.');
      }
      await tx`
        INSERT INTO programa_modulos(programa_id, modulo_clave, activo)
        VALUES (${minsur.id}, 'analisis_datos', true)
        ON CONFLICT (programa_id, modulo_clave)
        DO UPDATE SET activo = true, updated_at = now()
      `;
      // La navegación exige además visibilidad por rol; conservar los vetos existentes.
      await tx`
        INSERT INTO programa_rol_modulos(programa_id, rol_id, modulo_clave, visible)
        SELECT DISTINCT ${minsur.id}::uuid, r.id, 'analisis_datos', true
        FROM roles r JOIN roles_permisos rp ON rp.rol_id = r.id
        JOIN permisos p ON p.id = rp.permiso_id
        WHERE p.modulo = 'campo' AND p.accion = 'fichas_revisar'
          AND r.activo
        ON CONFLICT (programa_id, rol_id, modulo_clave) DO NOTHING
      `;
      // Reutilizar el traslado auditado, incluso si el runner lo omitió sin MINSUR.
      const migracion = readFileSync(new URL('../drizzle/0130_migrar_gases_cv_a_minsur.sql', import.meta.url), 'utf8');
      for (const bloque of migracion.split(/-->\s*statement-breakpoint/)) {
        if (bloque.trim()) await tx.unsafe(bloque);
      }
      const despues = await estado(tx);
      for (const filas of Object.values(despues.filas)) {
        if (filas.some((f) => f.codigo === 'CV' && f.cantidad > 0)) {
          throw new Error('Quedaron datos en CV; se revierte la operación completa.');
        }
      }
      const trazabilidad = await tx`
        SELECT lote, tabla, accion, count(*)::int AS cantidad
        FROM gas_migracion_espacio WHERE programa_destino = 'MINSUR'
        GROUP BY lote, tabla, accion ORDER BY lote, tabla, accion
      `;
      return { modo: 'aplicado', antes, despues, trazabilidad };
    });
    console.log(JSON.stringify(resultado, null, 2));
  }
} finally {
  await sql.end();
}
