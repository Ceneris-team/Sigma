/**
 * fix-personal-prueba.ts — Corrige el proyecto de prueba "Monitorista de prueba":
 * desasigna al personal real que se había asignado por error y crea personal
 * ficticio, claramente identificable como prueba, para asignarlo en su lugar.
 *
 * Ejecutar: npx ts-node src/db/fix-personal-prueba.ts
 */
import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { db } from './client';
import { proyectos, proyectoPersonal, personal } from './schema';

async function main() {
  const [proyecto] = await db
    .select()
    .from(proyectos)
    .where(eq(proyectos.nombre, 'Monitorista de prueba'));

  if (!proyecto) {
    console.error('❌ No se encontró el proyecto "Monitorista de prueba"');
    process.exit(1);
  }

  console.log(`🧪 Proyecto: ${proyecto.nombre} (${proyecto.id})`);

  // ── 1. Eliminar asignaciones de personal real ───────────────────────────
  const eliminadas = await db
    .delete(proyectoPersonal)
    .where(eq(proyectoPersonal.proyectoId, proyecto.id))
    .returning();
  console.log(`  ✅ Asignaciones eliminadas: ${eliminadas.length}`);

  // ── 2. Crear personal ficticio de prueba ─────────────────────────────────
  const personalPrueba = [
    { dni: '00000001', nombres: 'PRUEBA UNO', apellidos: 'MONITORISTA PRUEBA', cargo: 'MONITORISTA' },
    { dni: '00000002', nombres: 'PRUEBA DOS', apellidos: 'MONITORISTA PRUEBA', cargo: 'CONDUCTOR-MONITORISTA' },
    { dni: '00000003', nombres: 'PRUEBA TRES', apellidos: 'SUPERVISOR PRUEBA', cargo: 'SUPERVISOR OPERATIVO' },
  ];

  const creados = await db
    .insert(personal)
    .values(
      personalPrueba.map((p) => ({
        dni: p.dni,
        nombres: p.nombres,
        apellidos: p.apellidos,
        cargo: p.cargo,
        areaNombre: 'PRUEBA',
      })),
    )
    .returning();

  console.log(`  ✅ Personal de prueba creado (${creados.length}):`);
  creados.forEach((p) => console.log(`     - ${p.nombres} ${p.apellidos} (DNI ${p.dni}, cargo: ${p.cargo})`));

  // ── 3. Asignar el personal ficticio al proyecto ─────────────────────────
  const fechaAsignacion = new Date().toISOString().split('T')[0];
  await db.insert(proyectoPersonal).values(
    creados.map((p) => ({
      proyectoId: proyecto.id,
      personalId: p.id,
      rolEnProyecto: 'Monitorista',
      fechaAsignacion,
    })),
  );

  console.log('  ✅ Personal de prueba asignado al proyecto');
  process.exit(0);
}

main().catch((err) => {
  console.error('❌ Error:', err);
  process.exit(1);
});
