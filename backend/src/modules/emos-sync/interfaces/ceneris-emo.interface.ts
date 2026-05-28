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

export interface CenerisEmoRaw {
  trabajador_externo_id: string;
  dni: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string;
  cargo: string;
  activo: boolean;
  emo_id: string | null;
  aptitud: string | null;
  fecha_vencimiento: Date | null;
  fecha_programada: Date | null;
  fecha_realizacion: Date | null;
  tipo_emo: string | null;
  estado: string | null;
  restriccion: string | null;
  archivo_pdf: string | null;
  proyecto_nombre: string | null;
  subproyecto_codigo: string | null;
  subproyecto_nombre: string | null;
}

export interface CenerisEmoMapped {
  trabajadorExternoId: string;
  dni: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  cargo: string;
  activo: boolean;
  emoId: string | null;
  aptitud: string | null;
  fechaVencimiento: Date | null;
  fechaProgramada: Date | null;
  fechaRealizacion: Date | null;
  tipoEmo: string | null;
  estado: string | null;
  restriccion: string | null;
  archivoPdf: string | null;
  proyectoNombre: string | null;
  subproyectoCodigo: string | null;
  subproyectoNombre: string | null;
}

export interface CenerisEmoMapped {
  trabajadorExternoId: string;
  dni: string;
  nombres: string;
  apellidoPaterno: string;
  apellidoMaterno: string;
  cargo: string;
  activo: boolean;
  emoId: string | null;
  aptitud: string | null;
  fechaVencimiento: Date | null;
  fechaProgramada: Date | null;
  fechaRealizacion: Date | null;
  tipoEmo: string | null;
  estado: string | null;
  restriccion: string | null;
  archivoPdf: string | null;
  proyectoNombre: string | null;
}
