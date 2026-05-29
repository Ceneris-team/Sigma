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

// HU-10 — panel y tabla en página de ausencias
export interface ControlAusenciasHu10 {
  totalPersonal: number;
  ausenciasHoy: number;
  impactoCriticoProyectos: number;
}

export interface RegistroAusenciaHu10Item {
  id: string;
  personalId: string;
  monitoristaNombre: string;
  tipo: string;
  tipoLabel: string;
  estado: string;
  estadoLabel: string;
  impacto: 'ALTA' | 'Ninguno';
  fuente: FuenteAusencia;
  fechaInicio: string;
  fechaFin: string;
  documentoRespaldoUrl: string | null;
  documentoRespaldoNombre: string | null;
  createdAt: string;
  faltasAcumuladas: number;
  proyectos: Array<{ codigo: string; nombre: string }>;
}

export interface HistorialFaltaHu10Item {
  id: string;
  tipo: string;
  tipoLabel: string;
  estado: string;
  estadoLabel: string;
  fuente: FuenteAusencia;
  fechaInicio: string;
  fechaFin: string;
  proyectos: Array<{ codigo: string; nombre: string }>;
  createdAt: string;
}

export interface HistorialFaltasHu10Response {
  personalId: string;
  monitoristaNombre: string;
  faltas: HistorialFaltaHu10Item[];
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
  notificacionDestinatarios?: string | null;
  notificacionError?: string | null;
}
