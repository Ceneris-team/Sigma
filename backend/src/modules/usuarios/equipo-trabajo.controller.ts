import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, UseGuards } from '@nestjs/common';
import { RequiereModulo } from '../../common/guards/modulo-activo.guard';

import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { CambiarHibridoDto } from './dto/cambiar-hibrido.dto';
import { EquipoTrabajoService } from './equipo-trabajo.service';

/**
 * Módulo "Equipo de trabajo" (Cerro Verde).
 *
 * Exige sesión (el `JwtAuthGuard` global se aplica porque no hay `@Public()`)
 * y además restringe por rol: solo owner, líder de proyecto y supervisor ven
 * la composición de la cuadrilla y activan el modo híbrido. Monitoristas y
 * gabinetistas no entran ni por URL directa. `owner` está listado explícito
 * (RolesGuard no tiene bypass propio para superusuario, a diferencia de
 * PermisosGuard) — mismo criterio que ROLES_GESTION_CATALOGOS.
 */
const ROLES_EQUIPO_TRABAJO = ['owner', 'lider_proyecto', 'supervisor'];

@RequiereModulo('equipo_trabajo')
@Controller('equipo-trabajo')
@Roles(...ROLES_EQUIPO_TRABAJO)
@UseGuards(RolesGuard)
export class EquipoTrabajoController {
  constructor(private readonly equipoTrabajoService: EquipoTrabajoService) {}

  /** GET /equipo-trabajo?programa=CV — sin `programa` lista todo el padrón. */
  @Get()
  listar(@Query('programa') programa?: string) {
    return this.equipoTrabajoService.listar(programa);
  }

  /** El autor sale del JWT, no del body: quién asigna el híbrido es dato de
   *  auditoría y no debe poder falsificarse desde el cliente. */
  @Patch(':id/hibrido')
  cambiarHibrido(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CambiarHibridoDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const duracion =
      dto.hibrido && dto.duracionCantidad && dto.duracionUnidad
        ? { cantidad: dto.duracionCantidad, unidad: dto.duracionUnidad }
        : undefined;
    return this.equipoTrabajoService.cambiarHibrido(id, dto.hibrido, user?.sub ?? null, duracion);
  }
}
