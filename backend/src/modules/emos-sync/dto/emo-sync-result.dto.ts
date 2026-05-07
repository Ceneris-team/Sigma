export class EmoSyncResultDto {
  syncLogId: string;
  estado: 'completado' | 'offline' | 'error';
  iniciadoEn: string;
  finalizadoEn: string | null;
  totalProcesados: number;
  totalNuevos: number;
  totalActualizados: number;
  totalDescartados: number;
  observaciones: string | null;
}
