import {
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ROL_ADMINISTRADOR_PROGRAMA } from '../../common/acceso-programa';
import { PermisosGuard } from '../../common/guards/permisos.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { ConfiguracionEspacioService } from '../configuracion-espacio/configuracion-espacio.service';
import { ExportacionOrganizacionService } from './exportacion-organizacion.service';

@Controller('configuracion-espacio/:codigo/exportacion-organizacion')
@UseGuards(JwtAuthGuard, PermisosGuard, RolesGuard)
@Roles(ROL_ADMINISTRADOR_PROGRAMA)
export class ExportacionOrganizacionController {
  constructor(
    private readonly servicio: ExportacionOrganizacionService,
    private readonly espacios: ConfiguracionEspacioService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async solicitar(
    @Param('codigo') codigo: string,
    @CurrentUser() actor: JwtPayload,
  ) {
    const programa = await this.espacios.programaAdministrable(codigo, actor);
    return this.servicio.solicitar(programa.id, actor.sub);
  }

  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  async estado(
    @Param('codigo') codigo: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: JwtPayload,
  ) {
    const programa = await this.espacios.programaAdministrable(codigo, actor);
    return this.servicio.estado(programa.id, actor.sub, id);
  }

  @Get(':id/descargar')
  @Header('Cache-Control', 'private, no-store')
  async descargar(
    @Param('codigo') codigo: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: JwtPayload,
  ) {
    const programa = await this.espacios.programaAdministrable(codigo, actor);
    return this.servicio.descargar(programa.id, actor.sub, id);
  }
}
