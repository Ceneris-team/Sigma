// Asigna los monitoristas con firma predefinida a un proyecto, con rol
// "Monitorista" en `proyecto_personal`. Sin esta asignación el selector de
// monitorista en "Cierre de Ficha y Validación de Campo" no aparece, porque
// obtenerContextoFirmas() sólo lista personal del proyecto cuyo rol_en_proyecto
// coincide con '%monitorista%'.
//
// Uso:  npx tsx scripts/asignar-monitoristas-proyecto.ts [CODIGO_PROYECTO]
// Por defecto usa SM-0008.
import 'dotenv/config';
import { Client } from 'pg';

// DNIs de los tres monitoristas cuya firma vive en uploads/firmas_monitoristas/.
// Se empareja por DNI (no por nombre) para no depender de tildes ni del orden
// de apellidos.
// En orden alfabético por apellido, igual que la numeración de monitorista1/2/3.
const MONITORISTAS_DNI = [
  { dni: '73893293', firma: 'Israel Curipuri' },
  { dni: '72500001', firma: 'Vladimir Puma' },
  { dni: '76967181', firma: 'Jim Rodriguez' },
];

const codigoProyecto = process.argv[2] ?? 'SM-0008';

async function main() {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();

  const { rows: proyectos } = await c.query<{ id: string; nombre: string }>(
    `SELECT id, nombre FROM proyectos WHERE codigo = $1`,
    [codigoProyecto],
  );
  if (!proyectos.length) throw new Error(`No existe el proyecto ${codigoProyecto}`);
  const proyecto = proyectos[0];
  console.log(`\nProyecto: ${codigoProyecto} — ${proyecto.nombre}`);

  for (const m of MONITORISTAS_DNI) {
    const { rows: personas } = await c.query<{ id: string; nombres: string; apellidos: string }>(
      `SELECT id, nombres, apellidos FROM personal WHERE dni = $1`,
      [m.dni],
    );
    if (!personas.length) {
      console.log(`  ⚠️  Sin registro en personal para DNI ${m.dni} (${m.firma}) — se omite.`);
      continue;
    }
    const p = personas[0];
    const nombreCompleto = `${p.nombres} ${p.apellidos}`;

    // Una asignación activa por persona/proyecto: si ya existe se reactiva y se
    // corrige el rol en vez de duplicar la fila.
    const { rows: existentes } = await c.query<{ id: string }>(
      `SELECT id FROM proyecto_personal WHERE proyecto_id = $1 AND personal_id = $2`,
      [proyecto.id, p.id],
    );

    if (existentes.length) {
      await c.query(
        `UPDATE proyecto_personal
            SET rol_en_proyecto = 'Monitorista',
                fecha_desasignacion = NULL,
                updated_at = NOW()
          WHERE id = $1`,
        [existentes[0].id],
      );
      console.log(`  ♻️  Actualizado a Monitorista: ${nombreCompleto}`);
    } else {
      await c.query(
        `INSERT INTO proyecto_personal (proyecto_id, personal_id, rol_en_proyecto, fecha_asignacion)
         VALUES ($1, $2, 'Monitorista', CURRENT_DATE)`,
        [proyecto.id, p.id],
      );
      console.log(`  ✅ Asignado como Monitorista: ${nombreCompleto}`);
    }
  }

  const { rows: final } = await c.query(
    `SELECT p.nombres, p.apellidos, p.dni
       FROM proyecto_personal pp
       JOIN personal p ON p.id = pp.personal_id
      WHERE pp.proyecto_id = $1
        AND pp.fecha_desasignacion IS NULL
        AND pp.rol_en_proyecto ILIKE '%monitorista%'
      ORDER BY p.apellidos, p.nombres`,
    [proyecto.id],
  );
  console.log(`\nMonitoristas activos en ${codigoProyecto}:`);
  console.table(final);

  await c.end();
}

main().catch((e) => {
  console.error('❌ Error:', e.message);
  process.exit(1);
});
