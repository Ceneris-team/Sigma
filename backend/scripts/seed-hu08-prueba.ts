/**
 * Inyecta datos de prueba HU-08 en la BD configurada en DATABASE_URL.
 * Uso: npm run db:seed:hu08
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

  const file = path.join(__dirname, '..', 'drizzle', 'seed_hu08_datos_prueba.sql');
  const sql = postgres(url, { max: 1 });
  const raw = fs.readFileSync(file, 'utf8');

  // Quitar comentarios de línea y ejecutar el script completo (soporta TEMP tables en una sesión)
  const body = raw.replace(/--.*$/gm, '').trim();

  try {
    console.log('▶ Ejecutando seed HU-08 en', url.replace(/:[^:@]+@/, ':****@'));
    await sql.unsafe(body);
    console.log('✓ Datos de prueba HU-08 insertados correctamente.');
  } catch (err) {
    console.error('Error:', err);
    process.exit(1);
  } finally {
    await sql.end();
  }
}

main();
