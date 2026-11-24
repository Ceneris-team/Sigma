import { RequiereModulo } from '../../common/guards/modulo-activo.guard';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Patch,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { isDateString, isUUID } from 'class-validator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { RequierePermiso } from '../../common/guards/permisos.guard';
import { OwnerPlataformaInterceptor } from '../../common/owner-plataforma.interceptor';
import {
  CrearNormaLmpDto,
  ConfigurarLmpDto,
  EstadoNormaLmpDto,
} from './lmp.dto';
import { LmpService } from './lmp.service';

@RequiereModulo('campo')
@Controller('lmp')
export class LmpController {
  constructor(private readonly servicio: LmpService) {}
  @Get('normas')
  @RequierePermiso('campo', 'fichas_revisar')
  catalogo() {
    return this.servicio.catalogo();
  }
  @Post('normas')
  @Roles('owner')
  @UseGuards(RolesGuard)
  @UseInterceptors(OwnerPlataformaInterceptor)
  crear(@Body() dto: CrearNormaLmpDto, @CurrentUser() u: JwtPayload) {
    return this.servicio.crearNorma(dto, u.sub);
  }
  @Patch('normas/:id')
  @Roles('owner')
  @UseGuards(RolesGuard)
  @UseInterceptors(OwnerPlataformaInterceptor)
  estado(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EstadoNormaLmpDto,
    @CurrentUser() u: JwtPayload,
  ) {
    return this.servicio.estadoNorma(id, dto.activo, u.sub);
  }
  @Get('configuracion')
  @RequierePermiso('campo', 'fichas_revisar')
  configuracion() {
    return this.servicio.configuracion();
  }
  @Put('agentes/:id')
  @Roles('owner', 'administrador')
  @UseGuards(RolesGuard)
  configurar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfigurarLmpDto,
    @CurrentUser() u: JwtPayload,
  ) {
    return this.servicio.configurar(id, dto, u.sub);
  }
  @Get('reporte')
  @RequierePermiso('campo', 'fichas_revisar')
  reporte(@Query() q: Record<string, string>) {
    const pagina = q.pagina === undefined ? 1 : Number(q.pagina);
    if (!Number.isSafeInteger(pagina) || pagina < 1 || pagina > 100000)
      throw new BadRequestException('Página inválida.');
    for (const k of ['agenteId', 'proyectoId'])
      if (q[k] && !isUUID(q[k]))
        throw new BadRequestException('Filtro de identificador inválido.');
    for (const k of ['desde', 'hasta'])
      if (
        q[k] &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(q[k]) ||
          !isDateString(q[k], { strict: true }))
      )
        throw new BadRequestException('Fecha inválida.');
    if (q.desde && q.hasta && q.desde > q.hasta)
      throw new BadRequestException('El rango de fechas no es válido.');
    const estado = q.estado ?? 'excedido';
    if (
      ![
        'excedido',
        'conforme',
        'sin_resultado',
        'unidad_incompatible',
        'todos',
      ].includes(estado)
    )
      throw new BadRequestException('Estado inválido.');
    return this.servicio.reporte({
      ...q,
      pagina,
      estado: estado === 'todos' ? undefined : estado,
    });
  }
}
