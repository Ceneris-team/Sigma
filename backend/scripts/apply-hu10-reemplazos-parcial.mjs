import 'dotenv/config';
import postgres from 'postgres';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const db = postgres(process.env.DATABASE_URL);

await db.unsafe(
  readFileSync(join(__dirname, '../drizzle/seed_hu10_reemplazos_parcial.sql'), 'utf8'),
);

const resumen = await db`
  SELECT p.dni, p.nombres, p.apellidos, p.disponibilidad,
         COALESCE(pr.codigo, 'reserva imprevistos') AS proyecto
  FROM personal p
  LEFT JOIN proyecto_personal pp ON pp.personal_id = p.id AND pp.fecha_desasignacion IS NULL
  LEFT JOIN proyectos pr ON pr.id = pp.proyecto_id
  WHERE p.dni LIKE 'HU10REP%'
  ORDER BY p.dni
`;

console.log('OK — pool HU10REP actualizado:');
console.table(resumen);
await db.end();
