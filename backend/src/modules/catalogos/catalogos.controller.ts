import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { RequiereModulo } from '../../common/guards/modulo-activo.guard';
import { ROLES_GESTION_CATALOGOS } from '../../db/rbac-catalogo';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { CatalogosService } from './catalogos.service';
import { CrearOpcionCatalogoDto } from './dto/crear-opcion-catalogo.dto';
import { ActualizarOpcionCatalogoDto } from './dto/actualizar-opcion-catalogo.dto';

/**
 * Quién puede **modificar** los catálogos: solo el rol `supervisor` (pedido
 * explícito del cliente 2026-08-21 — antes podían monitorista, gabinete,
 * líder de proyecto y administrador, y cualquiera de ellos podía cambiar las
 * listas que ve todo el equipo).
 *
 * `owner` se mantiene porque es el superusuario del sistema, que ya salta
 * cualquier restricción de módulo en el resto de la plataforma (ver el
 * `esOwner ||` del menú del espacio); dejarlo fuera lo bloquearía de un
 * módulo que sí puede ver, sin ganar nada en seguridad.
 *
 * ⚠ La LECTURA (`GET`) sigue abierta a cualquier usuario autenticado: los 14
 * formularios de agente necesitan estas listas para poblar sus desplegables,
 * y quien los llena es el monitorista, no el supervisor.
 */

@RequiereModulo('catalogos')
@Controller('catalogos')
export class CatalogosController {
  constructor(private readonly catalogosService: CatalogosService) {}

  @RequiereModulo('catalogos', 'campo')
  @Get()
  listarTodos() {
    return this.catalogosService.listarTodos();
  }

  @RequiereModulo('catalogos', 'campo')
  @Get(':campo')
  listarPorCampo(@Param('campo') campo: string) {
    return this.catalogosService.listarPorCampo(campo);
  }

  @Post(':campo')
  @Roles(...ROLES_GESTION_CATALOGOS)
  @UseGuards(RolesGuard)
  crear(@Param('campo') campo: string, @Body() dto: CrearOpcionCatalogoDto, @CurrentUser() user: JwtPayload) {
    return this.catalogosService.crear(campo, dto, user?.sub ?? null);
  }

  @Patch('opciones/:id')
  @Roles(...ROLES_GESTION_CATALOGOS)
  @UseGuards(RolesGuard)
  actualizar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ActualizarOpcionCatalogoDto) {
    return this.catalogosService.actualizar(id, dto);
  }

  @Delete('opciones/:id')
  @Roles(...ROLES_GESTION_CATALOGOS)
  @UseGuards(RolesGuard)
  eliminar(@Param('id', ParseUUIDPipe) id: string) {
    return this.catalogosService.eliminar(id);
  }
}
