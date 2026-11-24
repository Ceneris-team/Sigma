import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { RolesTenantService } from './roles-tenant.service';
import { CrearRolTenantDto, EditarRolTenantDto } from './roles-tenant.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import {
  PermisosGuard,
  RequierePermiso,
} from '../../common/guards/permisos.guard';
import { OwnerPlataformaInterceptor } from '../../common/owner-plataforma.interceptor';

@Controller('configuracion-espacio/:codigo/roles-tenant')
@UseInterceptors(OwnerPlataformaInterceptor)
@UseGuards(JwtAuthGuard, RolesGuard, PermisosGuard)
@Roles('owner', 'administrador')
@RequierePermiso('roles', 'gestionar')
export class RolesTenantController {
  constructor(private readonly service: RolesTenantService) {}
  @Get()
  listar(@Param('codigo') c: string, @CurrentUser() u: JwtPayload) {
    return this.service.listar(c, u);
  }
  @Post()
  crear(
    @Param('codigo') c: string,
    @Body() dto: CrearRolTenantDto,
    @CurrentUser() u: JwtPayload,
  ) {
    return this.service.crear(c, dto, u);
  }
  @Patch(':id')
  editar(
    @Param('codigo') c: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EditarRolTenantDto,
    @CurrentUser() u: JwtPayload,
  ) {
    return this.service.editar(c, id, dto, u);
  }
  @Put(':id/usuarios/:usuarioId')
  asignar(
    @Param('codigo') c: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('usuarioId', ParseUUIDPipe) usuarioId: string,
    @CurrentUser() u: JwtPayload,
  ) {
    return this.service.asignar(c, id, usuarioId, u);
  }
  @Get(':id/historial')
  historial(
    @Param('codigo') c: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() u: JwtPayload,
  ) {
    return this.service.historial(c, id, u);
  }
}
