/** Consulta de solo lectura para conflictos de pertenencia previos a HT-20. */
import 'dotenv/config';
import postgres from 'postgres';
const url = process.env.DATABASE_URL_ADMIN || process.env.DATABASE_URL;
if (!url) throw new Error('Falta conexión de base de datos.');
const sql = postgres(url, { max: 1, connect_timeout: 10 });
try {
  await sql.begin('read only', async (tx) => {
    const [base] = await tx`SELECT current_database() AS base, current_schema() AS esquema`;
    const conflictos = await tx`
      SELECT f.id AS ficha_id, f.proyecto_id, f.equipo_id,
        pf.codigo AS espacio_ficha, pe.codigo AS espacio_equipo,
        e.numero_serie,
        (SELECT count(*)::int FROM fichas_monitoreo otras
          JOIN proyectos op ON op.id = otras.proyecto_id
          WHERE otras.equipo_id = e.id AND op.programa_id = e.programa_id) AS fichas_en_espacio_equipo,
        (SELECT count(*)::int FROM proyecto_equipos asignacion
          JOIN proyectos ap ON ap.id = asignacion.proyecto_id
          WHERE asignacion.equipo_id = e.id AND ap.programa_id = p.programa_id) AS asignaciones_en_espacio_ficha
      FROM fichas_monitoreo f
      JOIN proyectos p ON p.id = f.proyecto_id
      JOIN equipos e ON e.id = f.equipo_id
      LEFT JOIN programas pf ON pf.id = p.programa_id
      LEFT JOIN programas pe ON pe.id = e.programa_id
      WHERE p.programa_id IS DISTINCT FROM e.programa_id
      ORDER BY f.id
    `;
    console.log(JSON.stringify({ ...base, total: conflictos.length, conflictos }, null, 2));
  });
} finally { await sql.end(); }
