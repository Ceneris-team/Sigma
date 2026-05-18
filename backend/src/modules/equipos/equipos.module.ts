import { Module } from '@nestjs/common';
import { EquiposController, ProyectoEquiposController } from './equipos.controller';
import { EquiposService } from './equipos.service';
import { DrizzleModule } from '../../db/drizzle.module';

@Module({
  imports: [DrizzleModule],
  controllers: [EquiposController, ProyectoEquiposController],
  providers: [EquiposService],
  exports: [EquiposService],
})
export class EquiposModule {}