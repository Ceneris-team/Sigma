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
  const file = path.join(__dirname, '..', 'drizzle', 'seed_hu45_escenarios_ausencias.sql');
  const sql = postgres(url, { max: 1 });
  const body = fs.readFileSync(file, 'utf8').replace(/--.*$/gm, '').trim();
  try {
    await sql.unsafe(body);
    console.log('✓ Escenarios de ausencias HU-45 listos (HU45VAC01, HU45PER01, HU45ENF01, HU45EMG01).');
  } catch (err) {
    console.error(err);
    process.exit(1);
  } finally {
    await sql.end();
  }
}

main();
