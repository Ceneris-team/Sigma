export class EmoSyncResultDto {
  syncLogId: number;
  estado: 'completado' | 'offline' | 'error';
  iniciadoEn: Date;
  finalizadoEn: Date | null;
  totalProcesados: number;
  totalNuevos: number;
  totalActualizados: number;
  totalDescartados: number;
  observaciones: string | null;
}
