import 'dotenv/config';
import postgres from 'postgres';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const db = postgres(process.env.DATABASE_URL);

await db.unsafe(
  readFileSync(join(__dirname, '../drizzle/seed_ausencias_solicitudes_demo.sql'), 'utf8'),
);

const resumen = await db`
  SELECT
    a.estado,
    a.tipo,
    COUNT(*)::int AS total
  FROM ausencias a
  WHERE a.motivo LIKE '[DEMO-SOL-%'
  GROUP BY a.estado, a.tipo
  ORDER BY a.estado, a.tipo
`;

console.log('OK — solicitudes de ausencia demo. Resumen:');
console.table(resumen);
await db.end();
