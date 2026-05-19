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
  cargo: string | null;
  disponibilidad: DisponibilidadPersonal;
  diasDescansoAcumulados: string;
  fechaRetornoEstimada: string | null;
  activo: boolean;
  sedeId: string | null;
  sedeNombre: string | null;
  sedeUbicacion: string | null;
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
