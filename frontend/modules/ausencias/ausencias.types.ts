export type TipoAusenciaPlanificada = 'permiso' | 'vacaciones';
export type TipoAusenciaUrgente = 'enfermedad' | 'emergencia';

export interface AusenciaItem {
  id: string;
  tipo: string;
  fechaInicio: string;
  fechaFin: string;
  estado: string;
  motivo: string | null;
  documentoRespaldoUrl?: string | null;
  documentoRespaldoNombre?: string | null;
}

export interface BandejaAusenciaItem {
  id: string;
  tipo: string;
  fechaInicio: string;
  fechaFin: string;
  motivo: string | null;
  estado: string;
  motivoRechazo: string | null;
  solicitadoPor: string | null;
  validadoLiderPor: string | null;
  validadoLiderEn: string | null;
  aprobadoRrhhPor: string | null;
  aprobadoRrhhEn: string | null;
  createdAt: string;
  trabajadorNombres: string;
  trabajadorApellidos: string;
  trabajadorDni: string;
  trabajadorCargo: string | null;
}

export interface ValidarLiderPayload {
  aprobar: boolean;
  motivoRechazo?: string;
}

export interface AprobarRrhhPayload {
  aprobar: boolean;
  motivoRechazo?: string;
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

export interface ImpactoProyecto {
  proyectoId: string;
  proyectoNombre: string;
  puntosPendientes: number;
  monitoristasRestantes: number;
  diasRetrasoEstimados: number;
  horasRetrasoEstimadas: number;
  fechaFinProyectada: string | null;
  mensajeAlerta: string;
}

export interface ReemplazoSugerido {
  personalId: string;
  nombres: string;
  apellidos: string;
  dni: string;
  cargo: string | null;
  estadoEmo: string | null;
  habilitacionesOk: boolean;
  motivoHabilitacion: string | null;
  proyectoId: string;
  proyectoNombre: string;
  nivel?: 'apto' | 'parcial';
  motivoParcial?: string | null;
}

export interface PreviewAusenciaUrgenteResponse {
  trabajador: { id: string; nombre: string };
  proyectosAfectados: ImpactoProyecto[];
  reemplazosSugeridos: ReemplazoSugerido[];
}

export interface CrearAusenciaUrgenteResponse {
  id: string;
  mensaje: string;
  trabajador: { id: string; nombre: string };
  tipo: string;
  estado: string;
  disponibilidadBloqueada: boolean;
  proyectosAfectados: ImpactoProyecto[];
  reemplazosSugeridos: ReemplazoSugerido[];
  notificacionEnviada: boolean;
}
