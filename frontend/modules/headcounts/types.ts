export type HeadcountItem = {
  id: string;
  proyectoId: string;
  dni: string | null;
  codSap: string | null;
  nombresCompletos: string;
  nombres: string | null;
  apellidos: string | null;
  cargo: string | null;
  areaNombre: string | null;
  subAreaNombre: string | null;
  contrato: string | null;
  frente: string | null;
  guardiaSap: string | null;
  turno: string | null;
  grupo: string | null;
  grupo2: string | null;
  fechaIngreso: string | null;
  procedencia: string | null;
  distrito: string | null;
  activo: boolean;
  createdAt: string;
  updatedAt: string;
};

export type HeadcountResumen = {
  total: number;
  activos: number;
  porArea: { area: string; cantidad: number }[];
  porContrato: { contrato: string; cantidad: number }[];
};

export type ImportHeadcountResult = {
  total: number;
  creados: number;
  actualizados: number;
  omitidos: number;
  importacionId: string;
};

export type HeadcountImportacion = {
  id: string;
  nombreOriginal: string;
  totalFilas: number;
  creados: number;
  actualizados: number;
  omitidos: number;
  createdAt: string;
  usuarioNombres: string | null;
  usuarioApellidos: string | null;
};

export type HeadcountImportacionPreview = {
  headers: string[];
  rows: string[][];
};

export type SincronizarPersonalResultado = {
  total: number;
  personalCreados: number;
  personalAsignados: number;
  yaAsignados: number;
  sinDni: number;
};

export type QueryHeadcountsFiltros = {
  area?: string;
  subArea?: string;
  frente?: string;
  guardiaSap?: string;
  turno?: string;
  grupo?: string;
  contrato?: string;
  busqueda?: string;
  activo?: 'true' | 'false';
};
