/**
 * Ejecuta migraciones SQL manuales pendientes.
 * Uso: npm run db:migrate
 */
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';
import postgres from 'postgres';

dotenv.config({ path: path.join(__dirname, '..', '.env') });

/** Migraciones manuales idempotentes (fuera del journal de drizzle-kit). */
const MIGRATION_FILES = [
  '0004_hu11_alertas_emo.sql',            // tabla alertas_emo (HU-11)
  '0005_migrate_alertas_vencimiento.sql',
  '0005_hu09_trigger_descanso.sql',       // jornadas_campo.notas + trigger descanso
  '0006_puntos_totales_monitoreo.sql',
  '0006_hu10_ref_externa_rrhh.sql',
  '0007_historial_estado_equipos.sql',    // enum ubicacion + trigger (omite historial legacy)
  '0008_seed_tipos_habilitacion.sql',
  '0009_fix_trigger_ubicacion_equipo.sql',
  '0010_jornadas_campo_notas.sql',
  // Opcional: descomentar para datos demo variados en Ver personal → Calendario
  // 'seed_personal_jornadas_cronograma_demo.sql',
];

function parseStatements(raw: string): string[] {
  return raw
    .split(/-->\s*statement-breakpoint\s*/i)
    .map((s) => s.replace(/--.*$/gm, '').trim())
    .filter(Boolean);
}

async function runFile(sql: postgres.Sql, filePath: string) {
  const name = path.basename(filePath);
  if (!fs.existsSync(filePath)) {
    console.log(`  Omitido (no existe): ${name}`);
    return;
  }
  const statements = parseStatements(fs.readFileSync(filePath, 'utf8'));
  console.log(`\n▶ ${name} (${statements.length} bloques)`);
  for (let i = 0; i < statements.length; i++) {
    await sql.unsafe(statements[i]);
  }
  console.log(`  ✓ ${name}`);
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL no definida en backend/.env');
    process.exit(1);
  }

  const sql = postgres(url, { max: 1 });
  const drizzleDir = path.join(__dirname, '..', 'drizzle');

  try {
    for (const file of MIGRATION_FILES) {
      await runFile(sql, path.join(drizzleDir, file));
    }
    console.log('\nMigraciones completadas.');
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error('Error:', err);
  process.exit(1);
});
