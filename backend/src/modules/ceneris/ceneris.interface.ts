/** Fila de `recursoshumanos_trabajador` en la base de RRHH de Ceneris. */
export interface CenerisTrabajadorRaw {
  id: string;
  dni: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string;
  cargo: string | null;
  area_id: string | null;
  fecha_ingreso: string | null;
  fecha_cese: string | null;
  fecha_nacimiento: string | null;
  sexo: string | null;
  email: string | null;
  telefono: string | null;
  aptitud_actual: string | null;
  activo: boolean;
  centro_costo_id: string | null;
  empresa_id: string | null;
  user_id: string | null;
  sede_id: string | null;
  es_jefe: boolean;
  es_gerente: boolean;
}

export interface CenerisTrabajador {
  id: string;
  dni: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  nombreCompleto: string;
  cargo: string | null;
  areaId: string | null;
  fechaIngreso: string | null;
  fechaCese: string | null;
  fechaNacimiento: string | null;
  sexo: string | null;
  email: string | null;
  telefono: string | null;
  aptitudActual: string | null;
  activo: boolean;
  centroCostoId: string | null;
  empresaId: string | null;
  userId: string | null;
  sedeId: string | null;
  esJefe: boolean;
  esGerente: boolean;
}
