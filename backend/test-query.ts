import { db } from './src/db/client';
import { sql } from 'drizzle-orm';

async function fix() {
  try {
    await db.execute(sql`ALTER TYPE disponibilidad_personal ADD VALUE IF NOT EXISTS 'gabinete';`);
    await db.execute(sql`ALTER TYPE disponibilidad_personal ADD VALUE IF NOT EXISTS 'vacaciones';`);
    console.log("Valores añadidos al enum correctamente.");
  } catch (err) {
    console.error("DB Error:", err);
  }
  process.exit(0);
}
fix();
