import { and, eq, ne } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { ausencias } from '../../db/schema/personal';

/** Rango de ausencia para validar contención */
export interface RangoAusenciaExistente {
  id: string;
  tipo: string;
  fechaInicio: string;
  fechaFin: string;
}

/**
 * El nuevo rango queda totalmente dentro del existente (incluye igualdad).
 * Ej.: existente 23–29, nuevo 24–28 → true (bloquear).
 * Ej.: existente 23–29, nuevo 24–31 → false (extiende fin, permitir).
 */
export function esRangoContenidoEnExistente(
  nuevoInicio: string,
  nuevoFin: string,
  existenteInicio: string,
  existenteFin: string,
): boolean {
  return nuevoInicio >= existenteInicio && nuevoFin <= existenteFin;
}

export function encontrarAusenciaContenedora(
  existentes: RangoAusenciaExistente[],
  nuevoInicio: string,
  nuevoFin: string,
  excludeId?: string,
): RangoAusenciaExistente | undefined {
  return existentes.find((e) => {
    if (excludeId && e.id === excludeId) return false;
    return esRangoContenidoEnExistente(
      nuevoInicio,
      nuevoFin,
      e.fechaInicio,
      e.fechaFin,
    );
  });
}

export function mensajeConflictoAusencia(conflicto: RangoAusenciaExistente): string {
  return (
    `Ya existe una ausencia (${conflicto.tipo}) del ${conflicto.fechaInicio} al ${conflicto.fechaFin} ` +
    `que incluye por completo las fechas indicadas. ` +
    `Si necesita ampliar el período, registre una fecha de fin posterior a la ausencia existente.`
  );
}

/** Busca otra ausencia no rechazada que contenga el rango nuevo */
export async function buscarAusenciaContenedora(
  db: PostgresJsDatabase<typeof schema>,
  personalId: string,
  fechaInicio: string,
  fechaFin: string,
  excludeId?: string,
): Promise<RangoAusenciaExistente | null> {
  const rows = await db
    .select({
      id: ausencias.id,
      tipo: ausencias.tipo,
      fechaInicio: ausencias.fechaInicio,
      fechaFin: ausencias.fechaFin,
    })
    .from(ausencias)
    .where(
      and(eq(ausencias.personalId, personalId), ne(ausencias.estado, 'rechazada')),
    );

  return (
    encontrarAusenciaContenedora(rows, fechaInicio, fechaFin, excludeId) ?? null
  );
}
