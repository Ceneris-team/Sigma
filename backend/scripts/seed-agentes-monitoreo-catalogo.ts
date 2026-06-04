/**
 * Catálogo oficial agentes_monitoreo (22 agentes + desactiva obsoletos).
 * Uso: npm run db:seed:agentes
 */
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';
import postgres from 'postgres';

dotenv.config({ path: path.join(__dirname, '..', '.env') });

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL no definida en backend/.env');
    process.exit(1);
  }

  const file = path.join(__dirname, '..', 'drizzle', 'seed_agentes_monitoreo_catalogo.sql');
  const sql = postgres(url, { max: 1 });
  const raw = fs.readFileSync(file, 'utf8');
  const body = raw.replace(/--.*$/gm, '').trim();

  try {
    console.log('▶ Catálogo agentes_monitoreo en', url.replace(/:[^:@]+@/, ':****@'));
    await sql.unsafe(body);
    console.log('✓ 22 agentes activos (17 base + 5 nuevos).');
  } catch (err) {
    console.error('Error:', err);
    process.exit(1);
  } finally {
    await sql.end();
  }
}

main();
