/**
 * Aplica 0005_migrate_alertas_vencimiento.sql
 * Uso: npm run db:migrate:alertas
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

const migrationPath = path.join(__dirname, '..', 'drizzle', '0005_migrate_alertas_vencimiento.sql');
const raw = fs.readFileSync(migrationPath, 'utf8');

const statements = raw
  .split(/-->\s*statement-breakpoint\s*/i)
  .map((s) => s.replace(/--.*$/gm, '').trim())
  .filter(Boolean);

async function main() {
  const sql = postgres(DATABASE_URL!, { max: 1 });

  const [check] = await sql<{ ok: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'alertas_vencimiento'
        AND column_name = 'entidad_id'
    ) AS ok
  `;

  if (check.ok) {
    console.log('alertas_vencimiento ya tiene el esquema nuevo (entidad_id).');
    await sql.end();
    return;
  }

  console.log(`Aplicando ${statements.length} bloques...`);
  for (let i = 0; i < statements.length; i++) {
    console.log(`  [${i + 1}/${statements.length}]`);
    await sql.unsafe(statements[i]);
  }

  await sql.end();
  console.log('Migración alertas_vencimiento completada.');
}

main().catch((err) => {
  console.error('Error:', err);
  process.exit(1);
});
