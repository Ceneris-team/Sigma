import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Ip,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { ROL_OWNER } from '../../common/acceso-programa';
import {
  OrganizacionesService,
  type AutorOperacion,
} from './organizaciones.service';
import { ListarOrganizacionesDto } from './dto/listar-organizaciones.dto';
import { IndicadoresDto } from './dto/indicadores.dto';
import {
  CambiarPlanDto,
  MotivoOperacionDto,
} from './dto/operaciones-organizacion.dto';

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

  /**
   * GET /organizaciones/indicadores?meses=6 — SIG-596: MRR, churn y tenants
   * activos de hoy y de los últimos meses (1 a 24).
   */
  @Get('indicadores')
  indicadores(@Query() q: IndicadoresDto) {
    return this.organizaciones.indicadores(q.meses ?? 6);
  }

  /** GET /organizaciones/:id/auditoria — SIG-595: historial de operaciones. */
  @Get(':id/auditoria')
  historial(@Param('id', ParseUUIDPipe) id: string) {
    return this.organizaciones.historial(id);
  }

  /** PATCH /organizaciones/:id/plan — 422 plan inexistente, 409 si ya lo tiene. */
  @Patch(':id/plan')
  cambiarPlan(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CambiarPlanDto,
    @CurrentUser() user: JwtPayload,
    @Ip() ip: string,
  ) {
    return this.organizaciones.cambiarPlan(
      id,
      dto.plan,
      dto.motivo,
      autor(user, ip),
    );
  }

  /** POST /organizaciones/:id/suspender — 409 si ya está suspendida. */
  @Post(':id/suspender')
  @HttpCode(HttpStatus.OK)
  suspender(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MotivoOperacionDto,
    @CurrentUser() user: JwtPayload,
    @Ip() ip: string,
  ) {
    return this.organizaciones.suspender(id, dto.motivo, autor(user, ip));
  }

  /** POST /organizaciones/:id/reactivar — 409 si no está suspendida. */
  @Post(':id/reactivar')
  @HttpCode(HttpStatus.OK)
  reactivar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MotivoOperacionDto,
    @CurrentUser() user: JwtPayload,
    @Ip() ip: string,
  ) {
    return this.organizaciones.reactivar(id, dto.motivo, autor(user, ip));
  }
}

function autor(user: JwtPayload, ip: string | undefined): AutorOperacion {
  return { usuarioId: user.sub, ip: ip || null };
}
