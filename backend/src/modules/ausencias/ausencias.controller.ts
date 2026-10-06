import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  UseGuards,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AusenciasService } from './ausencias.service';
import { AusenciasSyncService } from './ausencias-sync.service'; // HU-10
import { RrhhApiKeyGuard } from './guards/rrhh-api-key.guard'; // HU-10
import { SyncAusenciaRrhhDto } from './dto/sync-ausencia-rrhh.dto'; // HU-10
import { Public } from '../auth/decorators/public.decorator';
import { RequiereModulo } from '../../common/guards/modulo-activo.guard';

@Controller('ausencias')
export class AusenciasController {
  constructor(
    private readonly ausenciasService: AusenciasService,
    private readonly ausenciasSyncService: AusenciasSyncService, // HU-10
  ) {}

  // HU-10: Webhook sincronización RRHH (API key, sin JWT)
  @Public()
  @Post('sync')
  @UseGuards(RrhhApiKeyGuard)
  @HttpCode(HttpStatus.OK)
  async syncFromRrhh(@Body() dto: SyncAusenciaRrhhDto) {
    return this.ausenciasSyncService.sincronizar(dto);
  }

  /**
   * Obtener saldo de vacaciones e historial de un trabajador.
   */
  @RequiereModulo('personal')
  @Get('personal/:id/saldo-vacaciones')
  async getSaldoVacaciones(@Param('id', ParseUUIDPipe) id: string) {
    return this.ausenciasService.getSaldoVacaciones(id);
  }

  /**
   * Asignaciones a proyectos/monitoreos (para calendario de disponibilidad).
   */
  @RequiereModulo('personal')
  @Get('personal/:id/asignaciones')
  async getAsignacionesPorPersonal(@Param('id', ParseUUIDPipe) id: string) {
    return this.ausenciasService.getAsignacionesPorPersonal(id);
  }

  @RequiereModulo('personal')
  @Get('personal/:id/bloques-cronograma')
  async getBloquesCronogramaPorPersonal(@Param('id', ParseUUIDPipe) id: string) {
    return this.ausenciasService.getBloquesCronogramaPorPersonal(id);
  }

  /**
   * Obtener todas las ausencias de un trabajador (para calendario).
   */
  @RequiereModulo('personal')
  @Get('personal/:id')
  async getAusenciasPorPersonal(@Param('id', ParseUUIDPipe) id: string) {
    return this.ausenciasService.getAusenciasPorPersonal(id);
  }
}
