export class EmoCenerisDto {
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
