import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { EmosSyncService } from '../services/emos-sync.service';
import { EmosAlertService } from '../services/emos-alert.service';

@Injectable()
export class EmosSyncJob {
  constructor(
    private readonly emosSyncService: EmosSyncService,
    private readonly emosAlertService: EmosAlertService,
  ) {}

  @Cron('0 */6 * * *')
  async ejecutarSyncProgramado(): Promise<void> {
    console.log('[SIGMA:EmoSync] Cron job iniciado — sincronización programada');
    try {
      const resultado = await this.emosSyncService.ejecutarSincronizacion('cron');
      console.log(
        `[SIGMA:EmoSync] Cron job finalizado — estado: ${resultado.estado}, nuevos: ${resultado.totalNuevos}, actualizados: ${resultado.totalActualizados}`,
      );
    } catch (error) {
      console.log('[SIGMA:EmoSync] Error en cron job de sync EMOs:', error);
    }
  }

  @Cron('0 8 * * *')
  async verificarAlertasEmo(): Promise<void> {
    console.log('[SIGMA:AlertaEMO] Cron job iniciado — verificación de alertas diaria');
    try {
      await this.emosAlertService.verificarYEnviarAlertas();
      console.log('[SIGMA:AlertaEMO] Cron job finalizado — alertas verificadas');
    } catch (error) {
      console.error('[SIGMA:AlertaEMO] Error en cron de alertas EMO:', error);
    }
  }
}
