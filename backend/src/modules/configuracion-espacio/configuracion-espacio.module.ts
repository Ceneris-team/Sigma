import { Module } from '@nestjs/common';
import { DrizzleModule } from '../../db/drizzle.module';
import { AuthModule } from '../auth/auth.module';
import { ConfiguracionEspacioController } from './configuracion-espacio.controller';
import { ConfiguracionEspacioService } from './configuracion-espacio.service';

@Module({
  imports: [DrizzleModule, AuthModule],
  controllers: [ConfiguracionEspacioController],
  providers: [ConfiguracionEspacioService],
  // ProgramasService lo usa para sembrar la configuración de un programa nuevo.
  exports: [ConfiguracionEspacioService],
})
export class ConfiguracionEspacioModule {}
