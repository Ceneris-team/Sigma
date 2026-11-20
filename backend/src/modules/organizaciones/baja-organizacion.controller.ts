import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Equals, IsUUID } from 'class-validator';
import {
  ROL_ADMINISTRADOR_PROGRAMA,
  ROL_OWNER,
} from '../../common/acceso-programa';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { ConfiguracionEspacioService } from '../configuracion-espacio/configuracion-espacio.service';
import { BajaOrganizacionService } from './baja-organizacion.service';
import { CertificadoBajaService } from './certificado-baja.service';

class SolicitarBajaDto {
  @IsUUID()
  exportacionId: string;

  @Equals(true, { message: 'Debes confirmar la baja de la organización.' })
  confirmar: boolean;
}

@Controller('configuracion-espacio/:codigo/baja-organizacion')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(ROL_ADMINISTRADOR_PROGRAMA)
export class BajaOrganizacionController {
  constructor(
    private readonly bajas: BajaOrganizacionService,
    private readonly espacios: ConfiguracionEspacioService,
    private readonly certificados: CertificadoBajaService,
  ) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  async estado(
    @Param('codigo') codigo: string,
    @CurrentUser() actor: JwtPayload,
  ) {
    const { id } = await this.espacios.programaAdministrable(codigo, actor);
    const baja = await this.bajas.estado(id);
    return {
      baja,
      credencialCertificado: baja ? await this.certificados.acceso(id) : null,
    };
  }

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @Header('Cache-Control', 'private, no-store')
  async solicitar(
    @Param('codigo') codigo: string,
    @Body() dto: SolicitarBajaDto,
    @CurrentUser() actor: JwtPayload,
  ) {
    const { id } = await this.espacios.programaAdministrable(codigo, actor);
    const baja = await this.bajas.solicitar(id, actor.sub, dto.exportacionId);
    return { baja, credencialCertificado: await this.certificados.acceso(id) };
  }
}

@Controller('organizaciones/:id/baja')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(ROL_OWNER)
export class EvidenciaBajaOrganizacionController {
  constructor(
    private readonly bajas: BajaOrganizacionService,
    private readonly certificados: CertificadoBajaService,
  ) {}

  @Get('acceso-certificado')
  @Header('Cache-Control', 'private, no-store')
  async acceso(@Param('id', ParseUUIDPipe) id: string) {
    const credencialCertificado = await this.certificados.acceso(id);
    if (!credencialCertificado)
      throw new NotFoundException('Baja no encontrada.');
    return { credencialCertificado };
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  async evidencia(@Param('id', ParseUUIDPipe) id: string) {
    const baja = await this.bajas.estado(id, true);
    if (!baja) throw new NotFoundException('Baja no encontrada.');
    return baja;
  }
}
