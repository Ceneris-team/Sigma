export type DisponibilidadPersonal =
  | 'disponible'
  | 'asignado'
  | 'gabinete'
  | 'descanso'
  | 'vacaciones'
  | 'ausente'
  | 'inactivo';

export type PersonalItem = {
  id: string;
  dni: string;
  nombres: string;
  apellidos: string;
  nombresCompletos: string | null;
  cargo: string | null;
  areaNombre: string | null;
  codSap: string | null;
  fechaIngreso: string | null;
  subAreaNombre: string | null;
  guardiaSap: string | null;
  frente: string | null;
  proyectoRrhh: string | null;
  turno: string | null;
  grupo: string | null;
  grupo2: string | null;
  disponibilidad: DisponibilidadPersonal;
  diasDescansoAcumulados: string;
  fechaRetornoEstimada: string | null;
  activo: boolean;
  sedeId: string | null;
  sedeNombre: string | null;
  sedeUbicacion: string | null;
  proyectoNombre: string | null;
  proyectoCodigo: string | null;
  proyectoFechaInicio: string | null;
  proyectoFechaFin: string | null;
};

export type PersonalItemConProyecto = PersonalItem & {
  proyectoId?: string | null;
  proyectoNombre?: string | null;
  rolEnProyecto?: string | null;
};

export type PersonalResumen = {
  total: number;
  porEstado: Record<string, number>;
  inactivo: number;
};

export type SedeMinera = {
  id: string;
  nombre: string;
  ubicacion: string;
  diasTraslado: number;
  diasInduccion: number;
};

export type PersonalAsignadoItem = {
  asignacionId: string;
  personalId: string;
  nombres: string;
  apellidos: string;
  dni: string;
  cargo: string | null;
  rolEnProyecto: string | null;
  fechaAsignacion: string;
};

export type PersonalDetalle = {
  id: string;
  dni: string;
  nombres: string;
  apellidos: string;
  nombresCompletos: string | null;
  cargo: string | null;
  disponibilidad: DisponibilidadPersonal;
  diasDescansoAcumulados: string | null;
  saldoVacaciones: string | null;
  fechaRetornoEstimada: string | null;
  activo: boolean;
  createdAt: string;
  sedeId: string | null;
  sedeNombre: string | null;
  sedeUbicacion: string | null;
  emo: {
    emoId: string;
    fechaEmision: string | null;
    fechaVencimiento: string | null;
    estadoAptitud: 'apto' | 'apto_con_restricciones' | 'no_apto' | null;
    estadoEmo: 'vigente' | 'por_vencer' | 'vencido' | 'sin_emo';
    diasParaVencer: number | null;
    restricciones: string | null;
    vigente: boolean;
  } | null;
  proyecto: {
    proyectoId: string;
    proyectoNombre: string;
    proyectoCodigo: string | null;
    proyectoEstado: string;
    proyectoFechaInicio: string;
    proyectoFechaFin: string;
    tipoServicio: string | null;
    rolEnProyecto: string | null;
    fechaAsignacion: string;
    clienteNombre: string | null;
    sedeMineraNombre: string | null;
    sedeMineraUbicacion: string | null;
  } | null;
};

export type PersonalElegibilidadItem = {
  personalId: string;
  nombres: string;
  apellidos: string;
  dni: string;
  cargo: string | null;
  disponibilidad: DisponibilidadPersonal;
  elegible: boolean;
  motivoBloqueo: string | null;
  estadoEmo: string | null;
  proyectoConflicto: string | null;
  enDescansoRegimen?: boolean;
  diasDescansoAcumulados?: string;
};

export type JornadaCampo = {
  id: string;
  fecha: string;
  horasJornada: number;
  generaDescanso: boolean;
  notas: string | null;
  registradoPor: string | null;
  createdAt: string;
  proyectoId: string | null;
  proyectoNombre: string | null;
  proyectoCodigo: string | null;
};

export type AjusteDescanso = {
  id: string;
  diasAjuste: string;
  motivo: string;
  registradoPor: string;
  createdAt: string;
};

export type SaldoDescanso = {
  diasAcumulados: number;
  periodoProyectado: { fechaInicio: string; fechaFin: string } | null;
  totalJornadas: number;
  ajustes: AjusteDescanso[];
};

export type AdvertenciaAsignacion = {
  tipo: string;
  mensaje: string;
  periodoDescanso?: { fechaInicio: string; fechaFin: string };
};

export type CreateJornadaCampoPayload = {
  personalId: string;
  proyectoId: string;
  fecha: string;
  horasJornada?: number;
  generaDescanso?: boolean;
  notas?: string;
};

export type CreateAjusteDescansoPayload = {
  personalId: string;
  delta: number;
  motivo: string;
};
