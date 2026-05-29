import 'dotenv/config';
import postgres from 'postgres';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const db = postgres(process.env.DATABASE_URL);

await db.unsafe(readFileSync(join(__dirname, '../drizzle/0010_jornadas_campo_notas.sql'), 'utf8'));

const cols = await db`
  SELECT column_name FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'jornadas_campo'
  ORDER BY ordinal_position
`;
console.log('Columnas:', cols.map((c) => c.column_name).join(', '));
await db.end();
