import { Module } from '@nestjs/common';
import { DrizzleModule } from '../../db/drizzle.module';
import { AuthModule } from '../auth/auth.module';
import { ProgramasController } from './programas.controller';
import { ProgramasService } from './programas.service';
import { ProgramaContextoService } from './programa-contexto.service';
import { ProgramaContextoMiddleware } from './programa-contexto.middleware';
import { ConfiguracionEspacioModule } from '../configuracion-espacio/configuracion-espacio.module';

@Module({
  imports: [DrizzleModule, AuthModule, ConfiguracionEspacioModule],
  controllers: [ProgramasController],
  providers: [ProgramasService, ProgramaContextoService, ProgramaContextoMiddleware],
  exports: [ProgramasService, ProgramaContextoService, ProgramaContextoMiddleware],
})
export class ProgramasModule {}
