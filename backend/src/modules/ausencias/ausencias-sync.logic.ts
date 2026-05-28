// HU-10 — reglas puras para sincronización RRHH → calendario SIGMA

export type TipoAusenciaSync = 'permiso' | 'vacaciones' | 'enfermedad' | 'emergencia';
export type EstadoAusenciaSync =
  | 'pendiente'
  | 'aprobado_lider'
  | 'pendiente_rrhh'
  | 'aprobada'
  | 'rechazada';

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
