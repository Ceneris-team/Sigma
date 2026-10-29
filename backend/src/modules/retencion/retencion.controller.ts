import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermisosGuard } from '../../common/guards/permisos.guard';
import { ROLES_ADMINISTRAN_PROGRAMA } from '../../common/acceso-programa';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { ConfiguracionEspacioService } from '../configuracion-espacio/configuracion-espacio.service';
import { RetencionService } from './retencion.service';
import { BloqueoRetencionDto, MotivoRetencionDto, PoliticaRetencionDto } from './retencion.dto';
import type { TipoRetencion } from './retencion.dto';

@Controller('configuracion-espacio/:codigo/retencion')
@UseGuards(JwtAuthGuard, PermisosGuard, RolesGuard)
@Roles(...ROLES_ADMINISTRAN_PROGRAMA)
export class RetencionController {
  constructor(private readonly service: RetencionService, private readonly espacios: ConfiguracionEspacioService) {}
  private async programa(codigo: string, actor: JwtPayload) {
    return (await this.espacios.programaAdministrable(codigo, actor)).id;
  }
  @Get()
  async estado(@Param('codigo') codigo: string, @CurrentUser() actor: JwtPayload) {
    return this.service.estado(await this.programa(codigo, actor));
  }
  @Get('recursos')
  async recursos(@Param('codigo') codigo: string, @CurrentUser() actor: JwtPayload) {
    return this.service.recursos(await this.programa(codigo, actor));
  }
  @Put('politicas/:tipo')
  async guardar(@Param('codigo') codigo: string, @Param('tipo') tipo: TipoRetencion,
    @Body() dto: PoliticaRetencionDto, @CurrentUser() actor: JwtPayload) {
    return this.service.guardar(await this.programa(codigo, actor), tipo, dto, actor.sub);
  }
  @Post('bloqueos')
  async bloquear(@Param('codigo') codigo: string, @Body() dto: BloqueoRetencionDto, @CurrentUser() actor: JwtPayload) {
    return this.service.bloquear(await this.programa(codigo, actor), dto, actor.sub);
  }
  @Post('bloqueos/:id/liberar')
  async liberar(@Param('codigo') codigo: string, @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MotivoRetencionDto, @CurrentUser() actor: JwtPayload) {
    return this.service.liberar(await this.programa(codigo, actor), id, dto.motivo, actor.sub);
  }
  @Post('ejecutar')
  async ejecutar(@Param('codigo') codigo: string, @CurrentUser() actor: JwtPayload) {
    return this.service.ejecutar(await this.programa(codigo, actor), 'manual', actor.sub);
  }
}
