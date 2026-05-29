import 'dotenv/config';
import postgres from 'postgres';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const db = postgres(process.env.DATABASE_URL);

await db.unsafe(
  readFileSync(join(__dirname, '../drizzle/seed_alertas_calibracion_demo.sql'), 'utf8'),
);

const resumen = await db`
  SELECT
    a.id,
    a.tipo_alerta,
    a.leida,
    a.enviada_en,
    eq.numero_serie,
    eq.nombre_modelo,
    c.fecha_vencimiento
  FROM alertas_vencimiento a
  INNER JOIN equipos eq ON eq.id = a.entidad_id
  LEFT JOIN certificados_calibracion c
    ON c.equipo_id = eq.id AND c.vigente = TRUE
  WHERE a.tipo_entidad = 'equipo_calibracion'
    AND a.leida = FALSE
  ORDER BY a.enviada_en DESC
  LIMIT 15
`;

console.log('OK — alertas calibración demo (activas). Resumen:');
console.table(resumen);
await db.end();
