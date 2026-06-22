/**
 * completar-tipos-equipo.ts — Analiza qué tipos de equipo usa cada ficha de
 * campo (filtroTipo en EquipoSelector) vs. lo que existe en tipos_equipo,
 * crea los tipos faltantes y agrega equipos de prueba (VB-Prueba) de esos
 * tipos al proyecto "Monitorista de prueba".
 *
 * Ejecutar: npx ts-node src/db/completar-tipos-equipo.ts
 */
import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { db } from './client';
import { tiposEquipo, equipos, proyectos, proyectoEquipos } from './schema';

async function main() {
  const tiposExistentes = await db.select().from(tiposEquipo);
  console.log('📋 Tipos de equipo actuales:');
  tiposExistentes.forEach((t) => console.log(`   - ${t.nombre} (activo: ${t.activo})`));

  // Tipos requeridos por las fichas de campo (filtroTipo en EquipoSelector)
  // filtroTipo -> nombre tipo de equipo / keyword que debe contener
  const requeridos = [
    { nombre: 'Sonómetro', keyword: 'sonom' },
    { nombre: 'Dosímetro', keyword: 'dosimet' },
    { nombre: 'Luxómetro', keyword: 'lux' },
    { nombre: 'Radiómetro UV', keyword: 'uv' },
    { nombre: 'Vibrómetro', keyword: 'vibr' },
    { nombre: 'Calibrador', keyword: 'calibr' },
    { nombre: 'Bomba de Muestreo', keyword: 'bomb', descripcion: 'Bomba de muestreo para partículas, sílice y humos metálicos.' },
    { nombre: 'Detector de Gases', keyword: 'gas', descripcion: 'Detector multigas / datalogger para gases y COV.' },
  ];

  const faltantes = requeridos.filter(
    (r) => !tiposExistentes.some((t) => t.nombre.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(r.keyword)),
  );

  if (faltantes.length > 0) {
    await db.insert(tiposEquipo).values(
      faltantes.map((f) => ({ nombre: f.nombre, descripcion: f.descripcion ?? null })),
    );
    console.log(`\n✅ Tipos de equipo creados: ${faltantes.map((f) => f.nombre).join(', ')}`);
  } else {
    console.log('\n✅ Todos los tipos requeridos ya existen.');
  }

  // ── Crear equipos de prueba para los tipos faltantes y asignarlos al proyecto de prueba ──
  if (faltantes.length === 0) {
    process.exit(0);
  }

  const [proyecto] = await db
    .select()
    .from(proyectos)
    .where(eq(proyectos.nombre, 'Monitorista de prueba'));

  if (!proyecto) {
    console.log('⚠️  No se encontró el proyecto "Monitorista de prueba"; no se crearon equipos de prueba.');
    process.exit(0);
  }

  const todosLosTipos = await db.select().from(tiposEquipo);
  const equiposExistentesCount = (await db.select().from(equipos)).length;

  const nuevosEquipos = faltantes.map((f, i) => {
    const tipo = todosLosTipos.find((t) => t.nombre === f.nombre)!;
    const sufijo = String(equiposExistentesCount + i + 1).padStart(3, '0');
    return {
      tipoEquipoId: tipo.id,
      numeroSerie: `VB-Prueba-${sufijo}`,
      nombreModelo: `${f.nombre} de Prueba`,
      marca: 'PRUEBA',
      ubicacion: 'CLIENTE' as const,
      proyectoAsignadoId: proyecto.id,
    };
  });

  const equiposCreados = await db.insert(equipos).values(nuevosEquipos).returning();
  console.log(`\n✅ Equipos de prueba creados (${equiposCreados.length}):`);
  equiposCreados.forEach((e) => console.log(`   - ${e.numeroSerie} (${e.nombreModelo})`));

  const fechaAsignacion = new Date().toISOString().split('T')[0];
  await db.insert(proyectoEquipos).values(
    equiposCreados.map((e) => ({
      proyectoId: proyecto.id,
      equipoId: e.id,
      fechaAsignacion,
    })),
  );
  console.log('✅ Equipos asignados al proyecto "Monitorista de prueba"');

  process.exit(0);
}

main().catch((err) => {
  console.error('❌ Error:', err);
  process.exit(1);
});
