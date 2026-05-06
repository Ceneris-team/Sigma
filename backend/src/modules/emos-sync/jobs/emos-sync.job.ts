import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { EmosSyncService } from '../services/emos-sync.service';

@Injectable()
export class EmosSyncJob {
  constructor(private readonly emosSyncService: EmosSyncService) {}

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
}
