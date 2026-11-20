import { Module } from '@nestjs/common';
import { DrizzleModule } from '../../db/drizzle.module';
import { AuthModule } from '../auth/auth.module';
import { ConfiguracionEspacioController } from './configuracion-espacio.controller';
import { ConfiguracionEspacioService } from './configuracion-espacio.service';
import { ComplementosGasesController } from './complementos-gases.controller';
import { ComplementosGasesService } from './complementos-gases.service';
import { MedicionGasesController } from './medicion-gases.controller';
import { MedicionGasesService } from './medicion-gases.service';
import { ModulosActivosService } from './modulos-activos.service';
import { VersionesAgenteService } from '../agentes/versiones-agente.service';
import { EditorAgentesService } from '../agentes/editor-agentes.service';

@Module({
  imports: [DrizzleModule, AuthModule],
  controllers: [ConfiguracionEspacioController, ComplementosGasesController, MedicionGasesController],
  providers: [
    ConfiguracionEspacioService,
    ModulosActivosService,
    ComplementosGasesService,
    MedicionGasesService,
    VersionesAgenteService,
    EditorAgentesService,
  ],
  // ProgramasService lo usa para sembrar la configuración de un programa nuevo.
  // ModulosActivosService lo usa el ModuloActivoGuard global (app.module).
  exports: [ConfiguracionEspacioService, ModulosActivosService, MedicionGasesService],
})
export class ConfiguracionEspacioModule {}
