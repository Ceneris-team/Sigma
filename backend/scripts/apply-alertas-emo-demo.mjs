import 'dotenv/config';
import postgres from 'postgres';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const db = postgres(process.env.DATABASE_URL);

await db.unsafe(
  readFileSync(join(__dirname, '../drizzle/seed_alertas_emo_demo.sql'), 'utf8'),
);

const resumen = await db`
  SELECT
    a.id,
    a.dias_anticipacion,
    a.leida,
    a.enviada_en,
    p.dni,
    p.nombres,
    p.apellidos,
    e.fecha_vencimiento
  FROM alertas_emo a
  INNER JOIN personal p ON p.id = a.personal_id
  INNER JOIN emos e ON e.id = a.entidad_id
  ORDER BY a.created_at DESC
  LIMIT 15
`;

console.log('OK — alertas EMO demo. Resumen:');
console.table(resumen);
await db.end();
