/**
 * fix-calibracion-equipos-prueba.ts — Los equipos VB-Prueba-* se crearon con
 * estado_calibracion='sin_certificado' (default), por lo que EquipoSelector
 * (filtra solo 'vigente' o 'por_vencer') no los mostraba en ninguna ficha de
 * campo. Se marcan como 'vigente' con vencimiento a 6 meses para que sean
 * utilizables de inmediato en pruebas.
 *
 * Ejecutar: npx ts-node src/db/fix-calibracion-equipos-prueba.ts
 */
import 'dotenv/config';
import { like } from 'drizzle-orm';
import { db } from './client';
import { equipos } from './schema';

async function main() {
  const fechaProximaCalibracion = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000)
    .toISOString()
    .split('T')[0];

  const actualizados = await db
    .update(equipos)
    .set({ estadoCalibracion: 'vigente', fechaProximaCalibracion })
    .where(like(equipos.numeroSerie, 'VB-Prueba-%'))
    .returning({ numeroSerie: equipos.numeroSerie });

  console.log(`✅ Equipos de prueba marcados como 'vigente' (${actualizados.length}):`);
  actualizados.forEach((e) => console.log(`   - ${e.numeroSerie}`));
  process.exit(0);
}

main().catch((err) => { console.error('❌ Error:', err); process.exit(1); });
