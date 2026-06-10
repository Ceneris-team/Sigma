/**
 * Pool de candidatos aptos para reemplazo HU-45.
 * Uso: npm run db:seed:hu45-candidatos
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

  const file = path.join(__dirname, '..', 'drizzle', 'seed_hu45_candidatos_reemplazo.sql');
  const sql = postgres(url, { max: 1 });
  const raw = fs.readFileSync(file, 'utf8');
  const body = raw.replace(/--.*$/gm, '').trim();

  try {
    console.log('▶ Ejecutando seed HU-45 candidatos en', url.replace(/:[^:@]+@/, ':****@'));
    await sql.unsafe(body);
    console.log('✓ Pool de reemplazo listo.');
    console.log('  Afectado de prueba: DNI HU45AFEC01 — Monitorista Afectado Demo HU45');
    console.log('  Candidatos: HU45REP01 … HU45REP08 (+ HU10REP05/06 si existen)');
    console.log('  Prueba: /emergencias/ausencias/registro — fechas hoy → hoy+2');
  } catch (err) {
    console.error('Error:', err);
    process.exit(1);
  } finally {
    await sql.end();
  }
}

main();
