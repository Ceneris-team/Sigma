import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  Request,
  UseGuards,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { LiderProyectoGuard } from './guards/lider-proyecto.guard';
import { AusenciasService } from './ausencias.service';
import { CrearAusenciaDto } from './dto/crear-ausencia.dto';
import { Public } from '../auth/decorators/public.decorator';

@Controller('ausencias')
export class AusenciasController {
  constructor(private readonly ausenciasService: AusenciasService) {}

  /**
   * HU-44: Registrar permiso o vacaciones.
   * Solo Líder de Proyecto puede crear ausencias manualmente.
   * Estado inicial: pendiente.
   */
  @Post()
  @UseGuards(JwtAuthGuard, LiderProyectoGuard)
  @HttpCode(HttpStatus.CREATED)
  async crear(
    @Body() dto: CrearAusenciaDto,
    @Request() req: any,
  ) {
    const usuarioId = req.user?.sub ?? '00000000-0000-0000-0000-000000000000';
    return this.ausenciasService.crear(dto, usuarioId);
  }

  /**
   * Obtener saldo de vacaciones e historial de un trabajador.
   */
  @Public()
  @Get('personal/:id/saldo-vacaciones')
  async getSaldoVacaciones(@Param('id', ParseUUIDPipe) id: string) {
    return this.ausenciasService.getSaldoVacaciones(id);
  }

  /**
   * Obtener todas las ausencias de un trabajador (para calendario).
   */
  @Public()
  @Get('personal/:id')
  async getAusenciasPorPersonal(@Param('id', ParseUUIDPipe) id: string) {
    return this.ausenciasService.getAusenciasPorPersonal(id);
  }
}
