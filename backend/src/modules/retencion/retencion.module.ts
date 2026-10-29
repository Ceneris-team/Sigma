import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { AuthModule } from '../auth/auth.module';
import { ConfiguracionEspacioModule } from '../configuracion-espacio/configuracion-espacio.module';
import { RetencionController } from './retencion.controller';
import { RetencionService } from './retencion.service';
import { RetencionFilter } from './retencion.filter';

@Module({
  imports: [AuthModule, ConfiguracionEspacioModule],
  controllers: [RetencionController],
  providers: [RetencionService, { provide: APP_FILTER, useClass: RetencionFilter }],
})
export class RetencionModule {}
