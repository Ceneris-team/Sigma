import 'dotenv/config';
import postgres from 'postgres';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const sqlPath = join(__dirname, '../drizzle/0009_fix_trigger_ubicacion_equipo.sql');
const migration = readFileSync(sqlPath, 'utf8');

const sql = postgres(process.env.DATABASE_URL);
await sql.unsafe(migration);
console.log('OK: fn_sync_ubicacion_equipo actualizado (ubicacion = CAMPO)');
await sql.end();
