/**
 * Ejecuta migraciones SQL manuales pendientes.
 * Uso:
 *   npm run db:migrate
 *   npm run db:migrate -- 0011_proyecto_sustentos.sql
 *
 * HT-29: el orden vive en src/db/migraciones.ts. Sobre una base vacía se
 * ejecuta la cadena completa desde 0000; sobre una base existente el esquema
 * base se adopta sin ejecutarse y solo corre lo pendiente.
 */
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';
import postgres from 'postgres';
import { sembrarRbacBase } from './rbac-sembrar';
import {
  CADENA_MIGRACIONES,
  MIGRACIONES,
  MIGRACIONES_BASE,
  RENOMBRADAS,
  renombradasSinRegistrar,
} from '../src/db/migraciones';

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const TRACKING_TABLE = '_manual_migrations';

function parseStatements(raw: string): string[] {
  return raw
    .split(/-->\s*statement-breakpoint\s*/i)
    .map((s) => s.replace(/--.*$/gm, '').trim())
    .filter(Boolean);
}

async function ensureMigrationTable(sql: postgres.Sql) {
  await sql.unsafe(`
    CREATE TABLE IF NOT EXISTS ${TRACKING_TABLE} (
      filename text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);
}

async function isApplied(
  sql: postgres.Sql,
  filename: string,
): Promise<boolean> {
  const rows = await sql<{ exists: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM ${sql(TRACKING_TABLE)} WHERE filename = ${filename}
    ) AS exists
  `;
  return rows[0]?.exists ?? false;
}

async function markApplied(sql: postgres.Sql, filename: string) {
  await sql`
    INSERT INTO ${sql(TRACKING_TABLE)} (filename)
    VALUES (${filename})
    ON CONFLICT (filename) DO NOTHING
  `;
}

/** Bases existentes: no re-ejecutar migraciones ya aplicadas manualmente. */
async function bootstrapExistingDb(sql: postgres.Sql) {
  const [{ count }] = await sql<{ count: string }[]>`
    SELECT COUNT(*)::text AS count FROM ${sql(TRACKING_TABLE)}
  `;
  if (Number(count) > 0) return;

  const [{ exists }] = await sql<{ exists: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'alertas_emo'
    ) AS exists
  `;
  if (!exists) return;

  const pendingNew = [
    '0011_proyecto_sustentos.sql',
    '0012_encargado_proyecto.sql',
    '0013_agentes_dosimetria_sonometria_silice.sql',
    '0115_gas_jornada_cierre.sql',
    '0116b_gas_archivos_originales.sql',
    '0117b_retencion_legal.sql',
    '0116_catalogo_detectores.sql',
    '0118_renombrar_analisis_de_gases.sql',
    '0119_idempotencia_solicitudes.sql',
    '0120_exportacion_excel_por_agente.sql',
    '0121_gas_tolerancia_deriva.sql',
    '0121b_plantillas_entregables.sql',
    '0122_quitar_trigger_bloqueo_login.sql',
    '0123_sesiones_refresh_rotativo.sql',
    '0124_invitaciones_organizacion.sql',
    '0125_revocar_invitaciones.sql',
    '0126_tenant_archivos_retencion.sql',
    '0127_rls_tenant.sql',
    '0128_rol_aplicacion_rls.sql',
    '0135_retencion_vista_rls.sql',
    '0136_completar_politicas_rls.sql',
    '0137_originales_fk_tenant.sql',
    '0138_conflictos_sync_fichas.sql',
    '0139_integridad_cadenas_custodia.sql',
    '0140_plantillas_extraccion_pdf.sql',
    '0141_exportaciones_excel_fk_agente_tenant.sql',
    '0142_notificaciones_organizacion.sql',
    '0143_roles_tenant.sql',
    '0144_hu03_fuente_o2.sql',
    '0145_visibilidad_catalogos_maestros.sql',
    '0146_lmp_excedencias.sql',
    '0151_ss307_consulta_gases.sql',
    '0152_ss21_importar_gases.sql',
  ];
  pendingNew.push(
    '0014_proyecto_alcance_servicio.sql',
    '0117_organizaciones_tenant.sql',
  );
  const prior = MIGRACIONES.filter((f) => !pendingNew.includes(f));
  for (const file of prior) {
    await markApplied(sql, file);
  }
  console.log(
    `\n◆ Bootstrap: ${prior.length} migraciones previas marcadas como ya aplicadas.`,
  );
}

/**
 * HT-29: las bases existentes registraron con su nombre anterior los archivos
 * que compartían prefijo. Se trasladan al nombre nuevo para no re-ejecutarlos.
 */
async function trasladarRenombradas(sql: postgres.Sql) {
  let trasladadas = 0;
  for (const [anterior, actual] of Object.entries(RENOMBRADAS)) {
    const filas = await sql`
      UPDATE ${sql(TRACKING_TABLE)} SET filename = ${actual}
      WHERE filename = ${anterior}
        AND NOT EXISTS (
          SELECT 1 FROM ${sql(TRACKING_TABLE)} WHERE filename = ${actual}
        )
    `;
    trasladadas += filas.count;
    // SS-33 (DEF-23): si ya se ejecutó también con el nombre nuevo, el
    // registro anterior sobra.
    const sobrantes = await sql`
      DELETE FROM ${sql(TRACKING_TABLE)}
      WHERE filename = ${anterior}
        AND EXISTS (
          SELECT 1 FROM ${sql(TRACKING_TABLE)} WHERE filename = ${actual}
        )
    `;
    trasladadas += sobrantes.count;
  }
  if (trasladadas > 0) {
    console.log(
      `\n◆ HT-29: ${trasladadas} registros pasados al nombre renumerado.`,
    );
  }
}

/**
 * SS-33 (DEF-23): si la base tiene una migración registrada con un nombre que
 * cambió y no está en RENOMBRADAS, db:migrate la volvería a ejecutar. Se
 * detiene antes de tocar nada.
 */
async function exigirRenombradasRegistradas(sql: postgres.Sql) {
  const filas = await sql<{ filename: string }[]>`
    SELECT filename FROM ${sql(TRACKING_TABLE)}
  `;
  const sin = renombradasSinRegistrar(filas.map((f) => f.filename));
  if (sin.length === 0) return;
  throw new Error(
    'La base tiene migraciones registradas con un nombre que ya no existe:\n' +
      sin.map((x) => `  - ${x.registro} (hoy ${x.actual})`).join('\n') +
      '\nSi es la misma migración, agrega el par a RENOMBRADAS en src/db/migraciones.ts. ' +
      'Si la base viene de una rama descartada, recréala. La base no se modificó.',
  );
}

/**
 * HT-29: el esquema base (0000–0003) solo se ejecuta sobre una base vacía. Si
 * la base ya tiene tablas, nació por otro camino (drizzle-kit o manual) y se
 * registra como aplicado sin tocarla.
 */
async function adoptarBaseExistente(sql: postgres.Sql) {
  const [{ tabla }] = await sql<{ tabla: string | null }[]>`
    SELECT to_regclass('public.roles')::text AS tabla
  `;
  if (!tabla) return;
  for (const file of MIGRACIONES_BASE) {
    await markApplied(sql, file);
  }
}

async function runFile(sql: postgres.Sql, filePath: string, filename: string) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`No existe drizzle/${filename}, que está en la cadena.`);
  }

  if (await isApplied(sql, filename)) {
    console.log(`\n○ ${filename} (ya aplicada)`);
    return;
  }

  const statements = parseStatements(fs.readFileSync(filePath, 'utf8'));
  console.log(`\n▶ ${filename} (${statements.length} bloques)`);
  for (let i = 0; i < statements.length; i++) {
    await sql.unsafe(statements[i]);
  }
  await markApplied(sql, filename);
  console.log(`  ✓ ${filename}`);
}

async function main() {
  // HT-21: las migraciones corren con el dueño de las tablas, no con sigma_app.
  const url = process.env.DATABASE_URL_ADMIN || process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL no definida en backend/.env');
    process.exit(1);
  }

  const onlyFile = process.argv[2]?.trim();
  const files = onlyFile
    ? CADENA_MIGRACIONES.filter((f) => f === onlyFile || f.endsWith(onlyFile))
    : CADENA_MIGRACIONES;

  if (onlyFile && files.length === 0) {
    console.error(`Migración no encontrada: ${onlyFile}`);
    console.error('Disponibles:', CADENA_MIGRACIONES.join(', '));
    process.exit(1);
  }

  const sql = postgres(url, { max: 1 });
  const drizzleDir = path.join(__dirname, '..', 'drizzle');

  try {
    await ensureMigrationTable(sql);
    // SS-33 (OBS-92): primero se revisa y después se traslada. Si se detiene
    // por un renombre sin registrar, la base queda sin ningún cambio.
    await exigirRenombradasRegistradas(sql);
    await trasladarRenombradas(sql);
    if (!onlyFile) {
      await bootstrapExistingDb(sql);
    }
    await adoptarBaseExistente(sql);

    for (const file of files) {
      // 0094 pudo correr antes de la siembra RBAC. Asegurar los roles antes
      // del backfill de navegación, también en una base recién creada.
      if (file === '0111_navegacion_roles_actuales.sql')
        await sembrarRbacBase(sql);
      await runFile(sql, path.join(drizzleDir, file), file);
    }
    console.log('\nMigraciones completadas.');

    // Solo en la corrida completa se repone todo el RBAC al final. La 0111 es
    // la excepción puntual: necesita esos roles antes de completar su menú.
    if (!onlyFile) {
      const r = await sembrarRbacBase(sql);
      console.log(
        `RBAC base: ${r.roles} roles, ${r.permisos} permisos y ${r.asignaciones} asignaciones nuevas.`,
      );
    }
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error('Error:', err);
  process.exit(1);
});
