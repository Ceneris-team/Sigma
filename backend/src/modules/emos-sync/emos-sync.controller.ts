import { Controller, Post, HttpCode, HttpStatus } from '@nestjs/common';
import { EmosSyncService } from './services/emos-sync.service';

@Controller('emos-sync')
export class EmosSyncController {
  constructor(private readonly emosSyncService: EmosSyncService) {}

  @Post('sync')
  @HttpCode(HttpStatus.OK)
  async sincronizarManual() {
    return this.emosSyncService.ejecutarSincronizacion('manual');
  }
}
