// src/modules/equipos/jobs/calibracion-alert.job.ts

import { Injectable } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CalibracionAlertService } from '../services/calibracion-alert.service';

@Injectable()
export class CalibracionAlertJob {
  constructor(private readonly calibracionAlertService: CalibracionAlertService) {}

  @Cron('0 8 * * *')   // mismo horario que el cron de EMOs
  async verificarAlertasCalibracion(): Promise<void> {
    console.log('[SIGMA:AlertaCAL] Cron iniciado — verificación diaria de calibración');
    try {
      await this.calibracionAlertService.verificarYEnviarAlertas();
      console.log('[SIGMA:AlertaCAL] Cron finalizado');
    } catch (error) {
      console.error('[SIGMA:AlertaCAL] Error en cron:', error);
    }
  }
}