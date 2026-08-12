import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { DrizzleModule } from '../../db/drizzle.module';
import { EquipoTrabajoExpiracionCron } from './equipo-trabajo-expiracion.cron';
import { EquipoTrabajoController } from './equipo-trabajo.controller';
import { EquipoTrabajoService } from './equipo-trabajo.service';
import { UsuariosController } from './usuarios.controller';
import { UsuariosService } from './usuarios.service';

@Module({
  imports: [DrizzleModule, ScheduleModule.forRoot()],
  controllers: [UsuariosController, EquipoTrabajoController],
  providers: [UsuariosService, EquipoTrabajoService, EquipoTrabajoExpiracionCron],
})
export class UsuariosModule {}
