/**
 * Siembra el RBAC base sin correr las migraciones.
 *
 *   npm run db:seed:roles
 *
 * Normalmente no hace falta: `npm run db:migrate` ya lo ejecuta al final. Sirve
 * para reponer roles/permisos en una base cuyas migraciones ya están al día.
 * A diferencia de `src/db/seed.ts`, no borra nada.
 */
import * as path from 'path';
import * as dotenv from 'dotenv';
import postgres from 'postgres';
import { sembrarRbacBase } from './rbac-sembrar';

dotenv.config({ path: path.join(__dirname, '..', '.env') });

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL no definida en backend/.env');
    process.exit(1);
  }

  const sql = postgres(url, { max: 1 });
  try {
    const r = await sembrarRbacBase(sql);
    console.log(`  ✅ Roles nuevos:        ${r.roles}`);
    console.log(`  ✅ Permisos nuevos:     ${r.permisos}`);
    console.log(`  ✅ Asignaciones nuevas: ${r.asignaciones}`);
    console.log('\n🌱 RBAC base al día.');
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error('❌ Error:', err);
  process.exit(1);
});
