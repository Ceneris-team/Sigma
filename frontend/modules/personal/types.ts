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
  /** Cuenta del panel enlazada a esta ficha (`usuarios.personal_id`), si existe.
   *  Es lo que distingue a quien se dio de alta como usuario del panel del resto
   *  de la planilla, que entra por la importación de Excel. */
  usuarioId: string | null;
  usuarioEmail: string | null;
  usuarioRol: RolUsuarioPersonal | null;
  /** Alta de la cuenta en el panel (ISO). Null si no tiene cuenta. */
  usuarioCreadoEn: string | null;
};

export type RolUsuarioPersonal =
  | 'monitorista'
  | 'gabinete'
  | 'administrador'
  | 'lider'
  | 'owner'
  | 'administrador_contrato';

/**
 * Cuenta con rol monitorista creada en el panel del espacio (apartado
 * "Monitoristas" de Ver personal). Viene de `usuarios`, no de la planilla: los
 * campos de ficha van en null mientras la cuenta no esté enlazada a un registro
 * de `personal`.
 */
export type UsuarioPanelItem = {
  usuarioId: string;
  nombres: string;
  apellidos: string;
  /** "Apellidos, Nombres" ya armado por el backend. */
  nombre: string;
  email: string;
  rol: RolUsuarioPersonal;
  /** Alta de la cuenta (ISO con zona). */
  creadoEn: string;
  activo: boolean;
  /** Ficha de personal enlazada; null = la cuenta se creó sin DNI. */
  personalId: string | null;
  dni: string | null;
  cargo: string | null;
  disponibilidad: DisponibilidadPersonal | null;
  personalActivo: boolean | null;
  sedeId: string | null;
  sedeNombre: string | null;
  /** Proyecto vigente (`proyecto_personal` sin fecha de desasignación). */
  proyectoId: string | null;
  proyectoNombre: string | null;
  proyectoCodigo: string | null;
  proyectoFechaInicio: string | null;
  proyectoFechaFin: string | null;
};

/** Proyecto abierto, ofrecido en el selector de Monitoristas. */
export type ProyectoAsignable = {
  id: string;
  codigo: string | null;
  nombre: string;
  fechaInicio: string | null;
  fechaFin: string | null;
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

/** Alta individual de un trabajador de planilla (POST /personal). */
export type CrearPersonalPayload = {
  dni: string;
  nombres: string;
  apellidos: string;
  cargo?: string;
  areaNombre?: string;
  subAreaNombre?: string;
  codSap?: string;
  /** YYYY-MM-DD */
  fechaIngreso?: string;
  sedeId?: string;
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
