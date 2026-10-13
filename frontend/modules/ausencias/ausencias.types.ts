export type TipoAusenciaPlanificada = 'permiso' | 'vacaciones';
export type TipoAusenciaUrgente = 'enfermedad' | 'emergencia';
/** HU-10 — los 4 tipos en el formulario de registro (campo + RRHH) */
export type TipoAusenciaRegistro = TipoAusenciaPlanificada | TipoAusenciaUrgente;
export type FuenteAusencia = 'manual' | 'sync_rrhh'; // HU-10

export interface AusenciaItem {
  id: string;
  tipo: string;
  fechaInicio: string;
  fechaFin: string;
  estado: string;
  motivo: string | null;
  fuente?: FuenteAusencia; // HU-10
  documentoRespaldoUrl?: string | null;
  documentoRespaldoNombre?: string | null;
}

export interface SaldoVacacionesResponse {
  personalId: string;
  nombre: string;
  saldoVacaciones: number;
  historialVacaciones: Array<{
    id: string;
    tipo: string;
    fechaInicio: string;
    fechaFin: string;
    motivo: string | null;
    estado: string;
    aprobadoPorNombre: string;
    aprobadoEn: string | null;
    dias: number;
  }>;
}

