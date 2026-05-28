import { Module } from '@nestjs/common';
import { DrizzleModule } from '../../db/drizzle.module';
import { ProyectosController } from './proyectos.controller';
import { MetasMonitoreoController } from './metas-monitoreo.controller';
import { ProyectosService } from './proyectos.service';

@Module({
  imports: [DrizzleModule],
  controllers: [ProyectosController, MetasMonitoreoController],
  providers: [ProyectosService],
  exports: [ProyectosService],
})
export class ProyectosModule {}