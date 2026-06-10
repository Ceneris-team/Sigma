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
  const file = path.join(__dirname, '..', 'drizzle', 'seed_asignar_zuniga_proyecto.sql');
  const sql = postgres(url, { max: 1 });
  const body = fs.readFileSync(file, 'utf8').replace(/--.*$/gm, '').trim();
  try {
    const rows = await sql.unsafe(body);
    console.log('✓ Asignación procesada.');
    const last = Array.isArray(rows) ? rows[rows.length - 1] : rows;
    if (Array.isArray(last) && last.length > 0) {
      console.table(last);
    } else {
      console.log(
        'No se encontró personal con nombre JESÚS FRANCISCO ZÚÑIGA VILLANUEVA. Verifique nombres en tabla personal.',
      );
    }
  } catch (err) {
    console.error(err);
    process.exit(1);
  } finally {
    await sql.end();
  }
}

main();
