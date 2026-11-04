/**
 * seed-proyecto-prueba.ts — Crea un proyecto de PRUEBA con cliente, sede,
 * personal (existente, real) y equipos ficticios (prefijo VB-Prueba) para
 * que el usuario pueda cargar data de muestra sobre un proyecto aislado.
 *
 * Ejecutar: npx ts-node src/db/seed-proyecto-prueba.ts
 */
import 'dotenv/config';
import { and, eq, getTableColumns, ilike, or, inArray } from 'drizzle-orm';
import { db } from './client';
import {
  clientes,
  programas,
  sedesMineras,
  proyectos,
  proyectoPersonal,
  personal,
  tiposEquipo,
  equipos,
  proyectoEquipos,
} from './schema';

async function main() {
  const tenantId = process.env.TENANT_ID?.trim();
  if (!tenantId) throw new Error('HT-20: define TENANT_ID con la organización de los datos de prueba.');
  const [organizacion] = await db.select({ id: programas.id }).from(programas).where(eq(programas.id, tenantId)).limit(1);
  if (!organizacion) throw new Error('TENANT_ID no corresponde a un espacio existente.');
  console.log('🧪 Creando proyecto de prueba...');

  // ── 1. Cliente y sede de prueba ──────────────────────────────────────────
  const [cliente] = await db
    .insert(clientes)
    .values({ razonSocial: 'Cliente de Prueba', programaId: tenantId })
    .returning();

  const [sede] = await db
    .insert(sedesMineras)
    .values({ nombre: 'Sede Prueba', ubicacion: 'Zona de pruebas', programaId: tenantId })
    .returning({ ...getTableColumns(sedesMineras) });

  console.log(`  ✅ Cliente: ${cliente.razonSocial} (${cliente.id})`);
  console.log(`  ✅ Sede: ${sede.nombre} (${sede.id})`);

  // ── 2. Proyecto de prueba ────────────────────────────────────────────────
  const hoy = new Date();
  const fechaInicio = hoy.toISOString().split('T')[0];
  const fechaFin = new Date(hoy.getTime() + 30 * 24 * 60 * 60 * 1000)
    .toISOString()
    .split('T')[0];

  const [proyecto] = await db
    .insert(proyectos)
    .values({
      nombre: 'Monitorista de prueba',
      programaId: tenantId,
      clienteId: cliente.id,
      sedeMineraId: sede.id,
      tipoServicio: 'Monitoreo ambiental (prueba)',
      fechaInicio,
      fechaFin,
      estado: 'en_planificacion',
    })
    .returning();

  console.log(`  ✅ Proyecto: ${proyecto.nombre} (${proyecto.id})`);

  // ── 3. Personal real existente con cargo de monitorista ────────────────
  const monitoristas = await db
    .select()
    .from(personal)
    .where(
      and(eq(personal.tenantId, tenantId), or(
        ilike(personal.cargo, '%monitorista%'),
        ilike(personal.cargo, '%supervisor operativo%'),
      )),
    )
    .limit(3);

  if (monitoristas.length === 0) {
    console.log('  ⚠️  No se encontró personal con cargo de monitorista; proyecto quedará sin personal asignado');
  } else {
    await db.insert(proyectoPersonal).values(
      monitoristas.map((p) => ({
        proyectoId: proyecto.id,
        personalId: p.id,
        rolEnProyecto: 'Monitorista',
        fechaAsignacion: fechaInicio,
      })),
    );
    console.log(`  ✅ Personal asignado (${monitoristas.length}):`);
    monitoristas.forEach((p) =>
      console.log(`     - ${p.nombres} ${p.apellidos} (DNI ${p.dni}, cargo: ${p.cargo})`),
    );
  }

  // ── 4. Tipos de equipo: asegurar catálogo completo ──────────────────────
  const tiposRequeridos = [
    { nombre: 'Vibrómetro', descripcion: 'Equipo para medición de vibración mano-brazo y cuerpo completo.' },
    { nombre: 'Calibrador', descripcion: 'Equipo para calibración de campo de instrumentos de medición.' },
  ];

  const tiposExistentes = await db.select().from(tiposEquipo).where(eq(tiposEquipo.tenantId, tenantId));
  const nombresExistentes = new Set(tiposExistentes.map((t) => t.nombre));

  const tiposNuevos = tiposRequeridos.filter((t) => !nombresExistentes.has(t.nombre));
  if (tiposNuevos.length > 0) {
    await db.insert(tiposEquipo).values(tiposNuevos.map(t => ({ ...t, programaId: tenantId })));
    console.log(`  ✅ Tipos de equipo creados: ${tiposNuevos.map((t) => t.nombre).join(', ')}`);
  }

  const todosLosTipos = await db.select().from(tiposEquipo).where(eq(tiposEquipo.tenantId, tenantId));
  const tipoPorNombre = (nombre: string) => todosLosTipos.find((t) => t.nombre === nombre)!;

  // ── 5. Equipos de prueba (prefijo VB-Prueba, claramente ficticios) ──────
  const equiposPrueba = [
    { tipo: 'Sonómetro', sufijo: '001' },
    { tipo: 'Dosímetro', sufijo: '002' },
    { tipo: 'Vibrómetro', sufijo: '003' },
    { tipo: 'Calibrador', sufijo: '004' },
    { tipo: 'Luxómetro', sufijo: '005' },
  ];

  const equiposCreados = await db
    .insert(equipos)
    .values(
      equiposPrueba.map((e) => ({
        tipoEquipoId: tipoPorNombre(e.tipo).id,
        numeroSerie: `VB-Prueba-${e.sufijo}`,
        nombreModelo: `${e.tipo} de Prueba`,
        marca: 'PRUEBA',
        ubicacion: 'OFICINA' as const,
      })),
    )
    .returning();

  console.log(`  ✅ Equipos de prueba creados (${equiposCreados.length}):`);
  equiposCreados.forEach((e) => console.log(`     - ${e.numeroSerie} (${e.nombreModelo})`));

  // ── 6. Asignar equipos al proyecto ──────────────────────────────────────
  await db.insert(proyectoEquipos).values(
    equiposCreados.map((e) => ({
      proyectoId: proyecto.id,
      equipoId: e.id,
      fechaAsignacion: fechaInicio,
    })),
  );

  await db
    .update(equipos)
    .set({ proyectoAsignadoId: proyecto.id, ubicacion: 'CLIENTE' })
    .where(inArray(equipos.id, equiposCreados.map((e) => e.id)));

  console.log('  ✅ Equipos asignados al proyecto');
  console.log('\n🧪 Proyecto de prueba creado exitosamente.');
  process.exit(0);
}

main().catch((err) => {
  console.error('❌ Error creando proyecto de prueba:', err);
  process.exit(1);
});
