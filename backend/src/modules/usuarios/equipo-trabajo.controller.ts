import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, UseGuards } from '@nestjs/common';

import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CambiarHibridoDto } from './dto/cambiar-hibrido.dto';
import { EquipoTrabajoService } from './equipo-trabajo.service';

/**
 * Módulo "Equipo de trabajo" (Cerro Verde).
 *
 * A diferencia de `UsuariosController` —que está marcado `@Public()` entero—,
 * este controller sí exige sesión (el `JwtAuthGuard` global se aplica porque no
 * hay `@Public()`) y además restringe por rol: solo el líder de proyecto y el
 * supervisor ven la composición de la cuadrilla y activan el modo híbrido.
 * Monitoristas y gabinetistas no entran ni por URL directa.
 */
const ROLES_EQUIPO_TRABAJO = ['lider_proyecto', 'supervisor'];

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

  @Patch(':id/hibrido')
  cambiarHibrido(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CambiarHibridoDto) {
    return this.equipoTrabajoService.cambiarHibrido(id, dto.hibrido);
  }
}
