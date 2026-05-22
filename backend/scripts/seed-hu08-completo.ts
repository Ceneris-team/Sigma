/**
 * Completa habilitaciones para todo el personal activo + escenario vencidas en una sede.
 * Uso: npm run db:seed:hu08:completo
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

  const file = path.join(
    __dirname,
    '..',
    'drizzle',
    'seed_hu08_completar_todos_personal.sql',
  );
  const sql = postgres(url, { max: 1 });
  const body = fs.readFileSync(file, 'utf8').replace(/--.*$/gm, '').trim();

  try {
    console.log('▶ Completando habilitaciones (todo el personal)...');
    console.log('  BD:', url.replace(/:[^:@]+@/, ':****@'));
    const rows = await sql.unsafe(body);
    console.log('✓ Listo. Revisa en pgAdmin el SELECT final (sede de prueba + conteos).');
    if (Array.isArray(rows) && rows.length) {
      console.log('  Último resultado:', rows[rows.length - 1]);
    }
  } catch (err) {
    console.error('Error:', err);
    process.exit(1);
  } finally {
    await sql.end();
  }
}

main();
