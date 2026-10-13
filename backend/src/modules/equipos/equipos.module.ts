import { Module } from '@nestjs/common';
import {
  EquiposController,
  ProyectoEquiposController,
} from './equipos.controller';
import { EquiposService } from './equipos.service';
import { DrizzleModule } from '../../db/drizzle.module';
import { CalibracionAlertService } from './services/calibracion-alert.service';
import { EstadoEquipoGuard } from './guards/estado-equipo.guard';

@Module({
  imports: [DrizzleModule],
  controllers: [EquiposController, ProyectoEquiposController],
  providers: [
    EquiposService,
    CalibracionAlertService,
    EstadoEquipoGuard,
  ],
  exports: [EquiposService],
})
export class EquiposModule {}
