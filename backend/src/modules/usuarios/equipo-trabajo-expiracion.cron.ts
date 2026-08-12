import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';

import { EquipoTrabajoService } from './equipo-trabajo.service';

/**
 * Apaga solo el modo híbrido que ya venció su plazo (Cerro Verde). El líder o
 * supervisor elige la duración al activarlo desde "Equipo de trabajo" — X
 * días, semanas, meses o años—; este cron es lo que hace cumplir ese plazo sin
 * que nadie tenga que acordarse de desactivarlo a mano: al vencer, la persona
 * vuelve a trabajar únicamente en su rol base (monitorista o gabinetista).
 */
@Injectable()
export class EquipoTrabajoExpiracionCron {
  private readonly logger = new Logger(EquipoTrabajoExpiracionCron.name);

  constructor(private readonly equipoTrabajoService: EquipoTrabajoService) {}

  /** Cada 15 minutos: la duración mínima es "1 día", así que no hace falta más
   *  frecuencia, y así se mantiene el costo de la consulta bajo. */
  @Cron('*/15 * * * *', { name: 'equipo-trabajo-hibrido-expiracion' })
  async apagarHibridosVencidos(): Promise<void> {
    try {
      const apagados = await this.equipoTrabajoService.revertirExpirados();
      if (apagados > 0) {
        this.logger.log(`Modo híbrido vencido: ${apagados} persona(s) volvieron a su rol base.`);
      }
    } catch (error) {
      this.logger.error('Error verificando expiración de híbridos:', error);
    }
  }
}
