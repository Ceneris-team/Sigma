import 'dotenv/config';
import postgres from 'postgres';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const db = postgres(process.env.DATABASE_URL);

await db.unsafe(
  readFileSync(join(__dirname, '../drizzle/seed_personal_jornadas_cronograma_demo.sql'), 'utf8'),
);

const resumen = await db`
  SELECT
    per.dni,
    per.nombres,
    per.apellidos,
    p.codigo AS proyecto,
    p.fecha_inicio,
    p.fecha_fin,
    pp.fecha_asignacion,
    (SELECT count(*)::int FROM jornadas_campo j WHERE j.personal_id = per.id) AS jornadas
  FROM proyecto_personal pp
  JOIN personal per ON per.id = pp.personal_id
  JOIN proyectos p ON p.id = pp.proyecto_id
  WHERE pp.fecha_desasignacion IS NULL AND per.activo = TRUE
  ORDER BY per.dni
  LIMIT 15
`;

console.log('OK — datos demo aplicados. Resumen:');
console.table(resumen);
await db.end();
