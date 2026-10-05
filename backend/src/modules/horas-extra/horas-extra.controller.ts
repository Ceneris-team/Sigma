import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  Request,
  UseGuards,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { RequiereModulo } from '../../common/guards/modulo-activo.guard';
import { HorasExtraService } from './horas-extra.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@UseGuards(JwtAuthGuard)
@RequiereModulo('horas_extra')
@Controller('horas-extra')
export class HorasExtraController {
  constructor(private readonly service: HorasExtraService) {}

  @Get()
  listar(
    @Query('proyectoId') proyectoId?: string,
    @Query('personalId') personalId?: string,
    @Query('estado') estado?: string,
  ) {
    return this.service.listar({ proyectoId, personalId, estado });
  }

  @Get(':id')
  obtener(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.obtener(id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  crear(
    @Body() body: {
      personalId: string;
      proyectoId: string;
      fechaTrabajo: string;
      horasSolicitadas: number;
      costoEstimado?: number;
      justificacion: string;
    },
    @Request() req: any,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.service.crear({ ...body, solicitadoPor: usuarioId });
  }

  @Post(':id/aprobar-jefe')
  @HttpCode(HttpStatus.OK)
  aprobarJefe(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { comentario?: string },
    @Request() req: any,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.service.aprobarJefe(id, usuarioId, body.comentario ?? null);
  }

  @Post(':id/aprobar-gerencia')
  @HttpCode(HttpStatus.OK)
  aprobarGerencia(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { comentario?: string },
    @Request() req: any,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.service.aprobarGerencia(id, usuarioId, body.comentario ?? null);
  }

  @Post(':id/rechazar')
  @HttpCode(HttpStatus.OK)
  rechazar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { motivo: string },
    @Request() req: any,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.service.rechazar(id, usuarioId, body.motivo);
  }

  @Post(':id/cancelar')
  @HttpCode(HttpStatus.OK)
  cancelar(@Param('id', ParseUUIDPipe) id: string, @Request() req: any) {
    const usuarioId = req.user?.sub ?? null;
    return this.service.cancelar(id, usuarioId);
  }

  @Post(':id/marcar-ejecutada')
  @HttpCode(HttpStatus.OK)
  marcarEjecutada(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.marcarEjecutada(id);
  }
}
