import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { DrizzleModule } from '../../db/drizzle.module';
import { AuthModule } from '../auth/auth.module';
import { AceptarInvitacionController } from './aceptar-invitacion.controller';
import { InvitacionesService } from './invitaciones.service';
import { EquipoTrabajoExpiracionCron } from './equipo-trabajo-expiracion.cron';
import { EquipoTrabajoController } from './equipo-trabajo.controller';
import { EquipoTrabajoService } from './equipo-trabajo.service';
import { MonitoristasController } from './monitoristas.controller';
import { MonitoristasService } from './monitoristas.service';
import { UsuariosController } from './usuarios.controller';
import { UsuariosService } from './usuarios.service';

@Module({
  imports: [DrizzleModule, AuthModule, ScheduleModule.forRoot()],
  // MonitoristasController va primero: sus rutas son más específicas que las de
  // UsuariosController (/usuarios/monitoristas/... frente a /usuarios/:id).
  controllers: [
    AceptarInvitacionController,
    MonitoristasController,
    UsuariosController,
    EquipoTrabajoController,
  ],
  providers: [
    UsuariosService,
    InvitacionesService,
    MonitoristasService,
    EquipoTrabajoService,
    EquipoTrabajoExpiracionCron,
  ],
})
export class UsuariosModule {}
