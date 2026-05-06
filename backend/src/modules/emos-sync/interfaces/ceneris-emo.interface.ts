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
  tipo_emo: string | null;
  estado: string | null;
  restriccion: string | null;
  archivo_pdf: string | null;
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
  fechaEmision: Date | null;
  tipoEmo: string | null;
  estado: string | null;
  restriccion: string | null;
  archivoPdf: string | null;
}
