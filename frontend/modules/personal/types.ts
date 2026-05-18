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

export type SedeMinera = {
  id: string;
  nombre: string;
  ubicacion: string;
  diasTraslado: number;
  diasInduccion: number;
};
