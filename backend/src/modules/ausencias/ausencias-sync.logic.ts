// HU-10 — reglas puras para sincronización RRHH → calendario SIGMA

export type TipoAusenciaSync = 'permiso' | 'vacaciones' | 'enfermedad' | 'emergencia';
export type EstadoAusenciaSync =
  | 'pendiente'
  | 'aprobado_lider'
  | 'pendiente_rrhh'
  | 'aprobada'
  | 'rechazada';

/** Trabajador que coincide con el DNI o el id del webhook, con su organización. */
export interface CandidatoTrabajadorSync {
  id: string;
  tenantId: string;
}

export type EleccionTrabajadorSync =
  | { tipo: 'encontrado'; personalId: string }
  | { tipo: 'no_encontrado' }
  | { tipo: 'ambiguo' };

/**
 * Desde HT-20 el DNI es único solo dentro de cada organización. Si la
 * búsqueda devuelve trabajadores de más de una organización, el webhook no
 * puede saber a cuál corresponde la ausencia: no se elige ninguno.
 */
export function elegirTrabajadorSync(
  candidatos: CandidatoTrabajadorSync[],
): EleccionTrabajadorSync {
  if (candidatos.length === 0) return { tipo: 'no_encontrado' };
  const organizaciones = new Set(candidatos.map((c) => c.tenantId));
  if (candidatos.length > 1 || organizaciones.size > 1) return { tipo: 'ambiguo' };
  return { tipo: 'encontrado', personalId: candidatos[0].id };
}

export function esEstadoBloqueante(estado: string): boolean {
  return estado === 'aprobada';
}

export function esEstadoCancelado(estado: string, accion?: string): boolean {
  return accion === 'cancelar' || estado === 'rechazada';
}

export function disponibilidadPorTipoAusencia(
  tipo: TipoAusenciaSync,
): 'ausente' | 'vacaciones' {
  return tipo === 'vacaciones' ? 'vacaciones' : 'ausente';
}

export function mapEstadoSync(
  estado: EstadoAusenciaSync,
  accion?: 'upsert' | 'cancelar',
): EstadoAusenciaSync {
  if (accion === 'cancelar') return 'rechazada';
  return estado;
}
