import { Controller, Post, HttpCode, HttpStatus, InternalServerErrorException } from '@nestjs/common';
import { EmosSyncService } from './services/emos-sync.service';

@Controller('emos-sync')
export class EmosSyncController {
  constructor(private readonly emosSyncService: EmosSyncService) {}

  @Post('sync')
  @HttpCode(HttpStatus.OK)
  async sincronizarManual() {
    try {
      return await this.emosSyncService.ejecutarSincronizacion('manual');
    } catch (error: any) {
      console.error('[SIGMA:EmoSync:Controller] Error en sincronización:', error);
      throw new InternalServerErrorException(
        error?.message ?? 'Error interno al sincronizar EMOs',
      );
    }
  }
}
