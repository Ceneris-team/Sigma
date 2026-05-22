export interface AusenciaItem {
  id: string;
  tipo: 'permiso' | 'vacaciones';
  fechaInicio: string;
  fechaFin: string;
  estado: string;
  motivo: string | null;
}

export interface HistorialVacacionItem {
  id: string;
  fechaInicio: string;
  fechaFin: string;
  dias: number;
  aprobadoPorNombre: string;
  aprobadoEn: string | null;
  motivo?: string | null;
}

export interface SaldoVacacionesResponse {
  personalId: string;
  nombre: string;
  saldoVacaciones: number | string;
  historialVacaciones: HistorialVacacionItem[];
}
