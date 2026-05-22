import * as dotenv from 'dotenv';
import * as path from 'path';
import postgres from 'postgres';

dotenv.config({ path: path.join(__dirname, '..', '.env') });

async function main() {
  const sql = postgres(process.env.DATABASE_URL!);
  const hoy = new Date().toISOString().slice(0, 10);

  const jocelyn = await sql`
    SELECT id, nombres, apellidos, disponibilidad
    FROM personal
    WHERE UPPER(nombres) LIKE '%JOCELYN%'
       OR (UPPER(apellidos) LIKE '%ARELLANO%' AND UPPER(apellidos) LIKE '%CALIXTO%')
  `;
  console.log('Personal Jocelyn:', jocelyn);

  const demo = await sql`
    SELECT id, codigo, estado, fecha_inicio::text, fecha_fin::text, puntos_totales_monitoreo
    FROM proyectos WHERE codigo = 'HU45-DEMO-001'
  `;
  console.log('Proyecto demo:', demo);

  for (const p of jocelyn) {
    const asig = await sql`
      SELECT pr.codigo, pr.nombre, pr.estado, pr.fecha_inicio::text, pr.fecha_fin::text,
             pp.fecha_asignacion::text, pp.fecha_desasignacion::text
      FROM proyecto_personal pp
      JOIN proyectos pr ON pr.id = pp.proyecto_id
      WHERE pp.personal_id = ${p.id}
    `;
    console.log(`Asignaciones ${p.nombres}:`, asig);

    const overlap = await sql`
      SELECT pr.codigo, pr.estado
      FROM proyecto_personal pp
      JOIN proyectos pr ON pr.id = pp.proyecto_id
      WHERE pp.personal_id = ${p.id}
        AND pp.fecha_desasignacion IS NULL
        AND pr.estado = 'activo'
        AND pr.fecha_inicio <= ${hoy}::date
        AND pr.fecha_fin >= ${hoy}::date
    `;
    console.log(`Overlap (${hoy}) ${p.nombres}:`, overlap);
  }

  const proyectoId = demo[0]?.id as string;
  const jocelynId = jocelyn[0]?.id as string;

  if (proyectoId && jocelynId) {
    const candidatos = await sql`
      SELECT p.id, p.nombres, p.apellidos, p.disponibilidad
      FROM personal p
      WHERE p.activo = TRUE
        AND p.id <> ${jocelynId}
        AND p.disponibilidad IN ('disponible', 'asignado', 'gabinete')
        AND NOT EXISTS (
          SELECT 1 FROM proyecto_personal pp
          JOIN proyectos px ON px.id = pp.proyecto_id
          WHERE pp.personal_id = p.id
            AND pp.fecha_desasignacion IS NULL
            AND px.estado = 'activo'
            AND px.id <> ${proyectoId}
            AND px.fecha_inicio <= ${hoy}::date
            AND px.fecha_fin >= ${hoy}::date
        )
      ORDER BY p.apellidos
      LIMIT 5
    `;
    console.log('Candidatos reemplazo (SQL):', candidatos);

    const sedeId = await sql`SELECT sede_minera_id FROM proyectos WHERE id = ${proyectoId}`;
    const tipos = await sql`
      SELECT COUNT(*)::int AS n FROM tipos_habilitacion
      WHERE sede_minera_id = ${sedeId[0].sede_minera_id} AND activo AND obligatorio
    `;
    console.log('Tipos hab obligatorios sede:', tipos[0]?.n);
  }

  await sql.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
