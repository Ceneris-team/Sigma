/**
 * Aplica la migración 0004_tipo_ubicacion_equipo.sql usando DATABASE_URL del .env
 * Uso: npm run db:migrate:ubicacion
 */
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';
import postgres from 'postgres';

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error('DATABASE_URL no está definida en backend/.env');
  process.exit(1);
}

const migrationPath = path.join(__dirname, '..', 'drizzle', 'historico', '0004_tipo_ubicacion_equipo.sql');
const raw = fs.readFileSync(migrationPath, 'utf8');

const statements = raw
  .split(/-->\s*statement-breakpoint\s*/i)
  .map((s) => s.replace(/--.*$/gm, '').trim())
  .filter(Boolean);

async function main() {
  const sql = postgres(DATABASE_URL!, { max: 1 });

  const [check] = await sql<{ exists: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM pg_enum e
      JOIN pg_type t ON e.enumtypid = t.oid
      WHERE t.typname = 'ubicacion_equipo' AND e.enumlabel = 'en_oficina'
    ) AS exists
  `;

  if (check.exists) {
    console.log('La migración ya está aplicada (enum ubicacion_equipo incluye OFICINA).');
    await sql.end();
    return;
  }

  console.log(`Aplicando ${statements.length} sentencias...`);
  for (let i = 0; i < statements.length; i++) {
    const stmt = statements[i];
    console.log(`  [${i + 1}/${statements.length}] ${stmt.slice(0, 70).replace(/\s+/g, ' ')}...`);
    await sql.unsafe(stmt);
  }

  await sql.end();
  console.log('Migración de ubicacion_equipo completada.');
}

main().catch((err) => {
  console.error('Error en migración:', err);
  process.exit(1);
});
