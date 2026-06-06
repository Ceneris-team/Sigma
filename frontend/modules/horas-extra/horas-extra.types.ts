export type EstadoHorasExtra =
  | 'solicitada'
  | 'aprobada_jefe'
  | 'aprobada_gerencia'
  | 'rechazada'
  | 'ejecutada'
  | 'cancelada';

export interface HorasExtraSolicitud {
  id: string;
  personalId: string;
  personalNombre: string | null;
  personalApellidos: string | null;
  personalDni: string | null;
  proyectoId: string;
  proyectoNombre: string | null;
  proyectoCodigo: string | null;
  fechaTrabajo: string;
  horasSolicitadas: string;
  costoEstimado: string | null;
  justificacion: string;
  estado: EstadoHorasExtra;
  solicitadoEn: string;
  aprobadoJefeEn: string | null;
  aprobadoJefeComentario: string | null;
  aprobadoGerenciaEn: string | null;
  aprobadoGerenciaComentario: string | null;
  rechazoMotivo: string | null;
  notificadoComercialEn: string | null;
}

export interface CrearHorasExtraPayload {
  personalId: string;
  proyectoId: string;
  fechaTrabajo: string;
  horasSolicitadas: number;
  costoEstimado?: number;
  justificacion: string;
}
