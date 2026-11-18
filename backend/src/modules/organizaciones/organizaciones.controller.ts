import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ROL_OWNER } from '../../common/acceso-programa';
import { OrganizacionesService } from './organizaciones.service';
import { ListarOrganizacionesDto } from './dto/listar-organizaciones.dto';

/**
 * HU-46: panel de superadministración de Ceneris. El super-admin de Ceneris
 * es el `owner` de la plataforma; ningún otro rol, tampoco el administrador
 * de un espacio, ve las demás organizaciones (403).
 */
@Controller('organizaciones')
@Roles(ROL_OWNER)
@UseGuards(RolesGuard)
export class OrganizacionesController {
  constructor(private readonly organizaciones: OrganizacionesService) {}

  /**
   * GET /organizaciones?q=&plan=&estado=&tipo=real|demo — todas las
   * organizaciones con plan, estado y uso, filtradas. `total` es el número
   * sin filtrar y `opciones` los valores de los desplegables.
   */
  @Get()
  listar(@Query() filtros: ListarOrganizacionesDto) {
    return this.organizaciones.listar(filtros);
  }
}
