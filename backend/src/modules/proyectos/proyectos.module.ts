import { Module } from '@nestjs/common';
import { DrizzleModule } from '../../db/drizzle.module';
import { ProyectosController } from './proyectos.controller';
import { MetasMonitoreoController } from './metas-monitoreo.controller';
import { ProyectosService } from './proyectos.service';
import { CronogramaModule } from '../cronograma/cronograma.module';

@Module({
  imports: [DrizzleModule, CronogramaModule],
  controllers: [ProyectosController, MetasMonitoreoController],
  providers: [ProyectosService],
  exports: [ProyectosService],
})
export class ProyectosModule {}