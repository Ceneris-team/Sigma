import { eq } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { equipos, tiposEquipo } from '../../db/schema/equipos';

/** Equipo lógico para fichas que no usan instrumento (cuestionarios, etc.). */
export const NUMERO_SERIE_EQUIPO_NO_APLICA = 'N/A-SIN-EQUIPO-CAMPO';
const TIPO_EQUIPO_NO_APLICA = 'Sin equipo (cuestionario)';

export async function obtenerEquipoIdNoAplicaMonitoreo(
  db: PostgresJsDatabase<typeof schema>,
): Promise<string> {
  const [existente] = await db
    .select({ id: equipos.id })
    .from(equipos)
    .where(eq(equipos.numeroSerie, NUMERO_SERIE_EQUIPO_NO_APLICA))
    .limit(1);

  if (existente) return existente.id;

  let [tipo] = await db
    .select({ id: tiposEquipo.id })
    .from(tiposEquipo)
    .where(eq(tiposEquipo.nombre, TIPO_EQUIPO_NO_APLICA))
    .limit(1);

  if (!tipo) {
    [tipo] = await db
      .insert(tiposEquipo)
      .values({
        nombre: TIPO_EQUIPO_NO_APLICA,
        descripcion: 'Placeholder para fichas de campo sin instrumento de medición.',
      })
      .returning({ id: tiposEquipo.id });
  }

  const [nuevo] = await db
    .insert(equipos)
    .values({
      tipoEquipoId: tipo.id,
      numeroSerie: NUMERO_SERIE_EQUIPO_NO_APLICA,
      nombreModelo: 'No aplica',
      marca: '—',
      estadoCalibracion: 'sin_certificado',
      estadoOperatividad: 'operativo',
      ubicacion: 'en_oficina',
      activo: true,
    })
    .returning({ id: equipos.id });

  return nuevo.id;
}
