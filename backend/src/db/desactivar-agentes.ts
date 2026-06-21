/**
 * desactivar-agentes.ts — Desactiva "Compuestos Mecánicos Volátiles" y "Ergonomía"
 * del catálogo de agentes de monitoreo (selector de agentes de higiene en ficha
 * de campo). Se desactivan (activo=false) en lugar de borrar para no romper
 * referencias históricas en proyecto_metas_monitoreo / monitoreo.
 *
 * Ejecutar: npx ts-node src/db/desactivar-agentes.ts
 */
import 'dotenv/config';
import { inArray } from 'drizzle-orm';
import { db } from './client';
import { agentesMonitoreo } from './schema';

async function main() {
  const nombres = ['Compuestos Mecánicos Volátiles', 'Ergonomía'];

  const actualizados = await db
    .update(agentesMonitoreo)
    .set({ activo: false })
    .where(inArray(agentesMonitoreo.nombre, nombres))
    .returning({ id: agentesMonitoreo.id, nombre: agentesMonitoreo.nombre });

  console.log(`✅ Agentes desactivados (${actualizados.length}):`);
  actualizados.forEach((a) => console.log(`   - ${a.nombre}`));
  process.exit(0);
}

main().catch((err) => {
  console.error('❌ Error:', err);
  process.exit(1);
});
