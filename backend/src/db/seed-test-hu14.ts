/**
 * seed-test-hu14.ts — Datos de prueba para HU-14 (SM118 – SM121)
 *
 * Crea 2 clientes, 2 sedes, 3 proyectos y 8 trabajadores con escenarios
 * distintos (EMO vigente, vencido, no apto, sin EMO, descanso, conflicto,
 * ausencia) para poder evidenciar cada sub-tarea.
 *
 * Ejecutar desde la carpeta /backend:
 *   npx ts-node -r tsconfig-paths/register src/db/seed-test-hu14.ts
 *
 * NO borra datos existentes. Si se ejecuta dos veces, falla por DNI único.
 */
import 'dotenv/config';
import { eq, sql } from 'drizzle-orm';
import { db } from './client';
import { clientes, sedesMineras, proyectos, proyectoPersonal } from './schema/proyectos';
import { personal } from './schema/auth';
import { emos } from './schema/emos';

async function main() {
  console.log('🧪  Seed HU-14 — iniciando…\n');

  // ── Guardia: evitar duplicados ─────────────────────────────────────────────
  const [existing] = await db
    .select({ id: personal.id })
    .from(personal)
    .where(eq(personal.dni, '70001001'))
    .limit(1);

  if (existing) {
    console.log('⚠️  Ya existe personal con DNI 70001001. Seed ya fue ejecutado.');
    console.log('   Para re-ejecutar, borra primero los registros con prefijo 7000100x.');
    process.exit(0);
  }

  // ── 1. Clientes ─────────────────────────────────────────────────────────────
  console.log('📋 Clientes…');
  const [c1, c2] = await db.insert(clientes).values([
    {
      razonSocial: 'MINERA SAN CRISTÓBAL S.A. (TEST)',
      ruc: '20509990001',
      contacto: 'Ing. Roberto Palma',
      email: 'rpalma@test-msancristobal.com',
    },
    {
      razonSocial: 'UNIÓN CONCESIONARIOS MINEROS S.A. (TEST)',
      ruc: '20509990002',
      contacto: 'Ing. Carmen Ríos',
      email: 'crios@test-ucmineros.com',
    },
  ]).returning();
  console.log(`  ✅ ${c1.razonSocial}`);
  console.log(`  ✅ ${c2.razonSocial}`);

  // ── 2. Sedes mineras ────────────────────────────────────────────────────────
  console.log('\n🏔️   Sedes mineras…');
  const [s1, s2] = await db.insert(sedesMineras).values([
    {
      nombre: 'Unidad Minera Pallancata (TEST)',
      ubicacion: 'Puno, Perú – 4 400 msnm',
      diasTraslado: 2,
      diasInduccion: 1,
    },
    {
      nombre: 'Unidad Minera Cerro Lindo (TEST)',
      ubicacion: 'Ica, Perú – 1 200 msnm',
      diasTraslado: 1,
      diasInduccion: 1,
    },
  ]).returning();
  console.log(`  ✅ ${s1.nombre}`);
  console.log(`  ✅ ${s2.nombre}`);

  // ── 3. Proyectos ─────────────────────────────────────────────────────────────
  // Fechas ajustadas a 2026 (fecha actual del sistema: 2026-05-19)
  console.log('\n📁 Proyectos…');
  const [proy1, proy2, proy3] = await db.insert(proyectos).values([
    {
      // Proyecto principal para las pruebas (SM118/SM121)
      codigo: 'PROJ-2026-TEST1',
      nombre: 'Monitoreo de Ruido Ocupacional – Pallancata [TEST]',
      clienteId: c1.id,
      sedeMineraId: s1.id,
      tipoServicio: 'Higiene Ocupacional',
      fechaInicio: '2026-05-01',
      fechaFin: '2026-07-31',
      estado: 'activo',
      alertaFacturacion: false,
    },
    {
      // Proyecto en planificación (para ver en la lista)
      codigo: 'PROJ-2026-TEST2',
      nombre: 'Monitoreo de Agentes Químicos – Cerro Lindo [TEST]',
      clienteId: c2.id,
      sedeMineraId: s2.id,
      tipoServicio: 'Higiene Industrial',
      fechaInicio: '2026-06-01',
      fechaFin: '2026-09-30',
      estado: 'en_planificacion',
      alertaFacturacion: false,
    },
    {
      // Proyecto largo — Sofía ya está asignada aquí (conflicto de fechas)
      codigo: 'PROJ-2026-TEST3',
      nombre: 'Monitoreo Ambiental Integral – Pallancata [TEST]',
      clienteId: c1.id,
      sedeMineraId: s1.id,
      tipoServicio: 'Monitoreo Ambiental',
      fechaInicio: '2026-03-01',
      fechaFin: '2026-12-31',
      estado: 'activo',
      alertaFacturacion: true,
    },
  ]).returning();
  console.log(`  ✅ ${proy1.codigo}  (activo  | 2026-05-01 → 2026-07-31)`);
  console.log(`  ✅ ${proy2.codigo}  (planif. | 2026-06-01 → 2026-09-30)`);
  console.log(`  ✅ ${proy3.codigo}  (activo  | 2026-03-01 → 2026-12-31)`);

  // ── 4. Personal (8 escenarios) ───────────────────────────────────────────────
  console.log('\n👥 Personal (8 trabajadores)…');
  const [p1, p2, p3, p4, p5, p6, p7, p8] = await db.insert(personal).values([
    // ── ELEGIBLES ──────────────────────────────────────────────────────────────
    {
      // SM120/SM121: aparece en el selector, se puede asignar
      dni: '70001001',
      nombres: 'Carlos Alberto',
      apellidos: 'García López',
      cargo: 'Monitorista de Campo',
      sedeId: s1.id,
      disponibilidad: 'disponible',
    },
    {
      // SM120/SM121: apto con restricciones — sale en selector con nota
      dni: '70001002',
      nombres: 'Ana María',
      apellidos: 'Rodríguez Meza',
      cargo: 'Monitorista Senior',
      sedeId: s1.id,
      disponibilidad: 'disponible',
    },
    {
      // SM119: en descanso — elegible pero genera ADVERTENCIA en backend/frontend
      dni: '70001003',
      nombres: 'Jorge Luis',
      apellidos: 'Vargas Pinto',
      cargo: 'Técnico de Campo',
      sedeId: s2.id,
      disponibilidad: 'descanso',
      diasDescansoAcumulados: '14.0',
    },
    // ── NO ELEGIBLES ───────────────────────────────────────────────────────────
    {
      // SM119: EMO vencido → bloqueo duro
      dni: '70001004',
      nombres: 'Rosa Elena',
      apellidos: 'Quispe Mamani',
      cargo: 'Monitorista de Campo',
      sedeId: s1.id,
      disponibilidad: 'disponible',
    },
    {
      // SM119: sin EMO registrado → bloqueo duro
      dni: '70001005',
      nombres: 'Miguel Ángel',
      apellidos: 'Flores Torres',
      cargo: 'Asistente de Campo',
      sedeId: s2.id,
      disponibilidad: 'disponible',
    },
    {
      // SM119: EMO vigente pero estado_aptitud = no_apto → bloqueo duro
      dni: '70001006',
      nombres: 'Elena Patricia',
      apellidos: 'Condori Huanca',
      cargo: 'Monitorista de Campo',
      sedeId: s1.id,
      disponibilidad: 'disponible',
    },
    {
      // SM119: asignada al PROJ-TEST3 (fechas solapan) → conflicto de proyecto
      dni: '70001007',
      nombres: 'Sofía Isabel',
      apellidos: 'Mamani Choque',
      cargo: 'Monitorista Senior',
      sedeId: s1.id,
      disponibilidad: 'asignado',
    },
    {
      // SM119: ausencia aprobada (vacaciones) en fechas del proyecto → bloqueo
      dni: '70001008',
      nombres: 'Pedro Antonio',
      apellidos: 'Huanca Berríos',
      cargo: 'Técnico Ambiental',
      sedeId: s2.id,
      disponibilidad: 'vacaciones',
    },
  ]).returning();

  console.log(`  ✅ [1] ${p1.apellidos}, ${p1.nombres}  — disponible`);
  console.log(`  ✅ [2] ${p2.apellidos}, ${p2.nombres}  — disponible`);
  console.log(`  ⚠️  [3] ${p3.apellidos}, ${p3.nombres}  — DESCANSO (advertencia)`);
  console.log(`  ❌ [4] ${p4.apellidos}, ${p4.nombres}  — EMO vencido`);
  console.log(`  ❌ [5] ${p5.apellidos}, ${p5.nombres}  — sin EMO`);
  console.log(`  ❌ [6] ${p6.apellidos}, ${p6.nombres}  — no apto`);
  console.log(`  ❌ [7] ${p7.apellidos}, ${p7.nombres}  — asignada a otro proyecto`);
  console.log(`  ❌ [8] ${p8.apellidos}, ${p8.nombres}  — ausencia aprobada`);

  // ── 5. EMOs ──────────────────────────────────────────────────────────────────
  console.log('\n🏥 EMOs (P5 queda sin EMO intencionalmente)…');
  await db.insert(emos).values([
    // P1: vigente, apto ✅
    {
      personalId: p1.id,
      fechaEmision: '2025-12-01',
      fechaVencimiento: '2027-12-31',
      estadoAptitud: 'apto',
      estadoEmo: 'vigente',
      vigente: true,
      fuenteOrigen: 'manual',
    },
    // P2: vigente, apto con restricciones ✅
    {
      personalId: p2.id,
      fechaEmision: '2025-11-15',
      fechaVencimiento: '2027-11-15',
      estadoAptitud: 'apto_con_restricciones',
      restricciones: 'No trabajar a más de 4 500 msnm. Revisión semestral obligatoria.',
      estadoEmo: 'vigente',
      vigente: true,
      fuenteOrigen: 'manual',
    },
    // P3: vigente, apto (persona en descanso) ⚠️
    {
      personalId: p3.id,
      fechaEmision: '2026-01-10',
      fechaVencimiento: '2028-01-10',
      estadoAptitud: 'apto',
      estadoEmo: 'vigente',
      vigente: true,
      fuenteOrigen: 'manual',
    },
    // P4: VENCIDO (vigente=false) ❌
    {
      personalId: p4.id,
      fechaEmision: '2024-01-01',
      fechaVencimiento: '2025-12-31',
      estadoAptitud: 'apto',
      estadoEmo: 'vencido',
      vigente: false,
      fuenteOrigen: 'manual',
    },
    // P5: SIN EMO — no hay fila para este personal
    // P6: vigente pero NO APTO ❌
    {
      personalId: p6.id,
      fechaEmision: '2026-03-01',
      fechaVencimiento: '2028-03-01',
      estadoAptitud: 'no_apto',
      restricciones: 'Hipoacusia bilateral moderada. Contraindicado para exposición a ruido ≥ 85 dB.',
      estadoEmo: 'vigente',
      vigente: true,
      fuenteOrigen: 'manual',
    },
    // P7: vigente, apto (pero asignada a otro proyecto) ❌
    {
      personalId: p7.id,
      fechaEmision: '2025-10-01',
      fechaVencimiento: '2027-10-01',
      estadoAptitud: 'apto',
      estadoEmo: 'vigente',
      vigente: true,
      fuenteOrigen: 'manual',
    },
    // P8: vigente, apto (pero tiene ausencia) ❌
    {
      personalId: p8.id,
      fechaEmision: '2026-02-15',
      fechaVencimiento: '2028-02-15',
      estadoAptitud: 'apto',
      estadoEmo: 'vigente',
      vigente: true,
      fuenteOrigen: 'manual',
    },
  ]);
  console.log('  ✅ 7 EMOs insertados (P5 sin EMO)');

  // ── 6. Asignación de P7 al PROJ-TEST3 (conflicto con TEST1 y TEST2) ─────────
  console.log('\n🔗 Asignando P7 al PROJ-TEST3…');
  await db.insert(proyectoPersonal).values({
    proyectoId: proy3.id,
    personalId: p7.id,
    rolEnProyecto: 'Monitorista Senior',
    fechaAsignacion: '2026-03-01',
  });
  console.log(`  ✅ Mamani Choque → ${proy3.codigo} (2026-03-01 … 2026-12-31)`);

  // ── 7. Ausencia aprobada para P8 (SQL directo — tabla aún no tiene todas las cols del schema) ──
  console.log('\n📅 Ausencia de vacaciones para P8…');
  await db.execute(sql`
    INSERT INTO ausencias (personal_id, tipo, fecha_inicio, fecha_fin, motivo, estado)
    VALUES (
      ${p8.id},
      'vacaciones',
      '2026-05-15',
      '2026-08-15',
      'Vacaciones anuales programadas - primera quincena mayo',
      'aprobada'
    )
  `);
  console.log('  ✅ Vacaciones aprobadas: 2026-05-15 → 2026-08-15');

  // ── Resumen final ─────────────────────────────────────────────────────────────
  const sep = '═'.repeat(68);
  console.log(`\n${sep}`);
  console.log('  SEED HU-14 COMPLETADO');
  console.log(sep);

  console.log(`
📌 PROYECTOS CREADOS
   PROJ-2026-TEST1  id: ${proy1.id}
   PROJ-2026-TEST2  id: ${proy2.id}
   PROJ-2026-TEST3  id: ${proy3.id}

🔗 ENDPOINTS PARA EVIDENCIAR LOS SM:

  SM118 — POST /proyectos/:id/personal
    POST /proyectos/${proy1.id}/personal
    Body: { "personalIds": ["${p1.id}", "${p2.id}"] }

  SM119 — Validaciones (esperar 400/409 al intentar):
    · EMO vencido   → personalId ${p4.id}  (Quispe Mamani)
    · Sin EMO       → personalId ${p5.id}  (Flores Torres)
    · No apto       → personalId ${p6.id}  (Condori Huanca)
    · Conflicto     → personalId ${p7.id}  (Mamani Choque — ya en TEST3)
    · Ausencia      → personalId ${p8.id}  (Huanca Berríos — vacaciones)
    · Descanso      → personalId ${p3.id}  (Vargas Pinto — advertencia, sí asigna)

  SM120 — GET /proyectos/${proy1.id}/personal/disponible
    Esperar 3 elegibles + 5 no elegibles con motivos

  SM121 — GET /proyectos/${proy1.id}/personal
    Ver asignados después del POST de SM118
`);

  process.exit(0);
}

main().catch((err) => {
  console.error('❌ Error en seed:', err);
  process.exit(1);
});
