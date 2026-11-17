import { Module } from '@nestjs/common';
import { DrizzleModule } from '../../db/drizzle.module';
import { AuthModule } from '../auth/auth.module';
import { ConfiguracionEspacioController } from './configuracion-espacio.controller';
import { ConfiguracionEspacioService } from './configuracion-espacio.service';
import { ModulosActivosService } from './modulos-activos.service';
import { VersionesAgenteService } from '../agentes/versiones-agente.service';
import { EditorAgentesService } from '../agentes/editor-agentes.service';

@Module({
  imports: [DrizzleModule, AuthModule],
  controllers: [ConfiguracionEspacioController],
  providers: [
    ConfiguracionEspacioService,
    ModulosActivosService,
    VersionesAgenteService,
    EditorAgentesService,
  ],
  // ProgramasService lo usa para sembrar la configuración de un programa nuevo.
  // ModulosActivosService lo usa el ModuloActivoGuard global (app.module).
  exports: [ConfiguracionEspacioService, ModulosActivosService],
})
export class ConfiguracionEspacioModule {}
