import { Module } from '@nestjs/common';
import { DrizzleModule } from '../../db/drizzle.module';
import { EquipoTrabajoController } from './equipo-trabajo.controller';
import { EquipoTrabajoService } from './equipo-trabajo.service';
import { UsuariosController } from './usuarios.controller';
import { UsuariosService } from './usuarios.service';

@Module({
  imports: [DrizzleModule],
  controllers: [UsuariosController, EquipoTrabajoController],
  providers: [UsuariosService, EquipoTrabajoService],
})
export class UsuariosModule {}
