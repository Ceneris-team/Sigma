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
  const file = path.join(__dirname, '..', 'drizzle', 'seed_cristina_legon_fichas_carga_data.sql');
  const sql = postgres(url, { max: 1 });
  const body = fs.readFileSync(file, 'utf8').replace(/--.*$/gm, '').trim();
  try {
    const rows = await sql.unsafe(body);
    console.log('✓ Fichas demo Cristina Legon Sanchez listas.');
    const last = Array.isArray(rows) ? rows[rows.length - 1] : rows;
    if (Array.isArray(last) && last.length > 0) {
      console.table(last);
    } else {
      console.log(
        'Sin filas nuevas (¿ya existían?) o falta proyecto activo. Revise: SELECT * FROM fichas_monitoreo WHERE dni_evaluado = \'45678912\';',
      );
    }
    console.log('\nFichas demo HU eliminadas. Excel locales:');
    console.log('  backend/fixtures/equipos-descarga/45678912-cristina-legon-sanchez/');
    console.log('  npx ts-node scripts/generar-xlsx-cristina-fixtures.ts');
  } catch (err) {
    console.error(err);
    process.exit(1);
  } finally {
    await sql.end();
  }
}

main();
