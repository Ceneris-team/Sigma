import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { DrizzleModule } from '../../db/drizzle.module';
import { OrganizacionesController } from './organizaciones.controller';
import { OrganizacionesService } from './organizaciones.service';
import { ConfiguracionEspacioModule } from '../configuracion-espacio/configuracion-espacio.module';
import { ExportacionOrganizacionController } from './exportacion-organizacion.controller';
import { ExportacionOrganizacionService } from './exportacion-organizacion.service';
import {
  BajaOrganizacionController,
  EvidenciaBajaOrganizacionController,
} from './baja-organizacion.controller';
import { BajaOrganizacionService } from './baja-organizacion.service';
import { CertificadoBajaController } from './certificado-baja.controller';
import { CertificadoBajaService } from './certificado-baja.service';

@Module({
  imports: [
    DrizzleModule,
    ConfiguracionEspacioModule,
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 30 }]),
  ],
  controllers: [
    OrganizacionesController,
    ExportacionOrganizacionController,
    BajaOrganizacionController,
    EvidenciaBajaOrganizacionController,
    CertificadoBajaController,
  ],
  providers: [
    OrganizacionesService,
    ExportacionOrganizacionService,
    BajaOrganizacionService,
    CertificadoBajaService,
  ],
})
export class OrganizacionesModule {}
