// src/modules/cronograma/cronograma.controller.ts
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { RequiereModulo } from '../../common/guards/modulo-activo.guard';
import type { Request } from 'express';
import { CronogramaService } from './cronograma.service';
import { ActivarCronogramaDto } from './dto/activar-cronograma.dto';
import { ActualizarCronogramaDto } from './dto/actualizar-cronograma.dto';
import { ActualizarSustentoDto } from './dto/actualizar-sustento.dto';
import { PreviewBloquesQueryDto } from './dto/preview-bloques-query.dto';
import { PreviewReprogramacionDto } from './dto/preview-reprogramacion.dto';
import { RegistrarDiasCampoDto } from './dto/registrar-dias-campo.dto';
import { RegistrarDiasTrasladoDto } from './dto/registrar-dias-traslado.dto';
import { RegistrarDiasInduccionDto } from './dto/registrar-dias-induccion.dto';
import { RegistrarDiasGabineteDto } from './dto/registrar-dias-gabinete.dto';
import { RegistrarDiasDescansoDto } from './dto/registrar-dias-descanso.dto';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermisosGuard, RequierePermiso } from '../../common/guards/permisos.guard';

@RequiereModulo('cronograma')
@Controller('cronograma')
export class CronogramaController {
  constructor(private readonly cronogramaService: CronogramaService) {}

  // ─── HU-47: Preview bloques ────────────────────────────────────────────────

  @Get('preview-bloques')
  // @RequierePermiso('proyectos', 'ver')
  @HttpCode(HttpStatus.OK)
  previewBloques(@Query() query: PreviewBloquesQueryDto) {
    return this.cronogramaService.previewBloques(query);
  }

  // ─── HU-47: Activar cronograma ─────────────────────────────────────────────

  @Post('proyectos/:proyectoId/activar')
  @UseGuards(JwtAuthGuard, PermisosGuard)
  @RequierePermiso('cronograma', 'registrar_dias')
  @HttpCode(HttpStatus.CREATED)
  activarCronograma(
    @Param('proyectoId', ParseUUIDPipe) proyectoId: string,
    @Body() dto: ActivarCronogramaDto,
    @Req() req: Request & { user?: any },
  ) {
    const usuarioId = req?.user?.sub ?? null;
    return this.cronogramaService.activarCronograma(proyectoId, dto, usuarioId);
  }

  // ─── HU-47: Bloques persistidos ───────────────────────────────────────────

  @Get('proyectos/:proyectoId/bloques')
  // @RequierePermiso('proyectos', 'ver')
  @HttpCode(HttpStatus.OK)
  getBloques(@Param('proyectoId', ParseUUIDPipe) proyectoId: string) {
    return this.cronogramaService.getBloquesByProyecto(proyectoId);
  }

  @Patch('proyectos/:proyectoId/bloques')
  // @RequierePermiso('proyectos', 'reprogramar')
  @HttpCode(HttpStatus.OK)
  actualizarCronograma(
    @Param('proyectoId', ParseUUIDPipe) proyectoId: string,
    @Body() dto: ActualizarCronogramaDto,
    @Req() req: Request & { user?: any },
  ) {
    const usuarioId = req?.user?.sub ?? null;
    return this.cronogramaService.actualizarCronograma(proyectoId, dto, usuarioId);
  }

  /**
   * HU-49: POST /cronograma/proyectos/:proyectoId/preview-reprogramacion
   * Previsualiza los bloques resultantes y los conflictos detectados sin
   * guardar nada.
   */
  @Post('proyectos/:proyectoId/preview-reprogramacion')
  @HttpCode(HttpStatus.OK)
  previewReprogramacion(
    @Param('proyectoId', ParseUUIDPipe) proyectoId: string,
    @Body() dto: PreviewReprogramacionDto,
  ) {
    return this.cronogramaService.previewReprogramacion(proyectoId, dto);
  }

  // ─── Sustento documental ───────────────────────────────────────────────────

  @Get('proyectos/:proyectoId/sustentos')
  @UseGuards(JwtAuthGuard, PermisosGuard)
  @RequierePermiso('cronograma', 'registrar_dias')
  @HttpCode(HttpStatus.OK)
  listarSustentos(@Param('proyectoId', ParseUUIDPipe) proyectoId: string) {
    return this.cronogramaService.listarSustentos(proyectoId);
  }

  @Post('proyectos/:proyectoId/sustento')
  @UseGuards(JwtAuthGuard, PermisosGuard)
  @RequierePermiso('cronograma', 'registrar_dias')
  @HttpCode(HttpStatus.OK)
  actualizarSustento(
    @Param('proyectoId', ParseUUIDPipe) proyectoId: string,
    @Body() dto: ActualizarSustentoDto,
    @Req() req: Request & { user?: any },
  ) {
    const usuarioId = req?.user?.sub ?? null;
    return this.cronogramaService.actualizarSustento(proyectoId, dto, usuarioId);
  }

  // ─── HU-15: Registrar días de campo ───────────────────────────────────────

  @Post('proyectos/:proyectoId/dias-campo')
  // @RequierePermiso('cronograma', 'registrar_dias')
  @HttpCode(HttpStatus.CREATED)
  registrarDiasCampo(
    @Param('proyectoId', ParseUUIDPipe) proyectoId: string,
    @Body() dto: RegistrarDiasCampoDto,
    @Req() req: Request & { user?: any },
  ) {
    const usuarioId = req?.user?.sub ?? null;
    return this.cronogramaService.registrarDiasCampo(proyectoId, dto, usuarioId);
  }

  // ─── HU-15: Listar días de campo ──────────────────────────────────────────

  @Get('proyectos/:proyectoId/dias-campo')
  // @RequierePermiso('proyectos', 'ver')
  @HttpCode(HttpStatus.OK)
  getDiasCampo(@Param('proyectoId', ParseUUIDPipe) proyectoId: string) {
    return this.cronogramaService.getDiasCampo(proyectoId);
  }

  // ─── HU-15: Eliminar un día de campo ──────────────────────────────────────

  @Delete('proyectos/:proyectoId/dias-campo/:diaId')
  // @RequierePermiso('cronograma', 'registrar_dias')
  @HttpCode(HttpStatus.OK)
  eliminarDiaCampo(
    @Param('proyectoId', ParseUUIDPipe) proyectoId: string,
    @Param('diaId', ParseUUIDPipe) diaId: string,
  ) {
    return this.cronogramaService.eliminarDiaCampo(proyectoId, diaId);
  }

  // ─── HU-Traslado: Registrar días de traslado (bulk) ──────────────────────

  @Post('proyectos/:proyectoId/dias-traslado')
  // @RequierePermiso('cronograma', 'registrar_dias')
  @HttpCode(HttpStatus.CREATED)
  registrarDiasTraslado(
    @Param('proyectoId', ParseUUIDPipe) proyectoId: string,
    @Body() dto: RegistrarDiasTrasladoDto,
    @Req() req: Request & { user?: any },
  ) {
    const usuarioId = req?.user?.sub ?? null;
    return this.cronogramaService.registrarDiasTraslado(proyectoId, dto, usuarioId);
  }

  // ─── HU-Traslado: Listar días de traslado ────────────────────────────────

  @Get('proyectos/:proyectoId/dias-traslado')
  // @RequierePermiso('proyectos', 'ver')
  @HttpCode(HttpStatus.OK)
  getDiasTraslado(@Param('proyectoId', ParseUUIDPipe) proyectoId: string) {
    return this.cronogramaService.getDiasTraslado(proyectoId);
  }

  // ─── HU-Traslado: Eliminar un día de traslado ────────────────────────────

  @Delete('proyectos/:proyectoId/dias-traslado/:diaId')
  // @RequierePermiso('cronograma', 'registrar_dias')
  @HttpCode(HttpStatus.OK)
  eliminarDiaTraslado(
    @Param('proyectoId', ParseUUIDPipe) proyectoId: string,
    @Param('diaId', ParseUUIDPipe) diaId: string,
  ) {
    return this.cronogramaService.eliminarDiaTraslado(proyectoId, diaId);
  }

  // ─── HU-17: Registrar días de inducción (bulk) ──────────────────────────

  @Post('proyectos/:proyectoId/dias-induccion')
  // @RequierePermiso('cronograma', 'registrar_dias')
  @HttpCode(HttpStatus.CREATED)
  registrarDiasInduccion(
    @Param('proyectoId', ParseUUIDPipe) proyectoId: string,
    @Body() dto: RegistrarDiasInduccionDto,
    @Req() req: Request & { user?: any },
  ) {
    const usuarioId = req?.user?.sub ?? null;
    return this.cronogramaService.registrarDiasInduccion(proyectoId, dto, usuarioId);
  }

  // ─── HU-17: Listar días de inducción ────────────────────────────────────

  @Get('proyectos/:proyectoId/dias-induccion')
  // @RequierePermiso('proyectos', 'ver')
  @HttpCode(HttpStatus.OK)
  getDiasInduccion(@Param('proyectoId', ParseUUIDPipe) proyectoId: string) {
    return this.cronogramaService.getDiasInduccion(proyectoId);
  }

  // ─── HU-17: Eliminar un día de inducción ────────────────────────────────

  @Delete('proyectos/:proyectoId/dias-induccion/:diaId')
  // @RequierePermiso('cronograma', 'registrar_dias')
  @HttpCode(HttpStatus.OK)
  eliminarDiaInduccion(
    @Param('proyectoId', ParseUUIDPipe) proyectoId: string,
    @Param('diaId', ParseUUIDPipe) diaId: string,
  ) {
    return this.cronogramaService.eliminarDiaInduccion(proyectoId, diaId);
  }

  // ─── HU-18: Registrar días de gabinete (bulk) ──────────────────────────────

  @Post('proyectos/:proyectoId/dias-gabinete')
  // @RequierePermiso('cronograma', 'registrar_dias')
  @HttpCode(HttpStatus.CREATED)
  registrarDiasGabinete(
    @Param('proyectoId', ParseUUIDPipe) proyectoId: string,
    @Body() dto: RegistrarDiasGabineteDto,
    @Req() req: Request & { user?: any },
  ) {
    const usuarioId = req?.user?.sub ?? null;
    return this.cronogramaService.registrarDiasGabinete(proyectoId, dto, usuarioId);
  }

  // ─── HU-18: Listar días de gabinete ────────────────────────────────────────

  @Get('proyectos/:proyectoId/dias-gabinete')
  // @RequierePermiso('proyectos', 'ver')
  @HttpCode(HttpStatus.OK)
  getDiasGabinete(@Param('proyectoId', ParseUUIDPipe) proyectoId: string) {
    return this.cronogramaService.getDiasGabinete(proyectoId);
  }

  // ─── HU-18: Eliminar un día de gabinete ────────────────────────────────────

  @Delete('proyectos/:proyectoId/dias-gabinete/:diaId')
  // @RequierePermiso('cronograma', 'registrar_dias')
  @HttpCode(HttpStatus.OK)
  eliminarDiaGabinete(
    @Param('proyectoId', ParseUUIDPipe) proyectoId: string,
    @Param('diaId', ParseUUIDPipe) diaId: string,
  ) {
    return this.cronogramaService.eliminarDiaGabinete(proyectoId, diaId);
  }

  // ─── HU-19: Listar regimenes laborales ────────────────────────────────

  @Get('regimenes-laborales')
  // @RequierePermiso('cronograma', 'ver')
  @HttpCode(HttpStatus.OK)
  listarRegimenes() {
    return this.cronogramaService.listarRegimenes();
  }

  // ─── HU-19: Registrar días de descanso (bulk) ─────────────────────────

  @Post('proyectos/:proyectoId/dias-descanso')
  // @RequierePermiso('cronograma', 'registrar_dias')
  @HttpCode(HttpStatus.CREATED)
  registrarDiasDescanso(
    @Param('proyectoId', ParseUUIDPipe) proyectoId: string,
    @Body() dto: RegistrarDiasDescansoDto,
    @Req() req: Request & { user?: any },
  ) {
    const usuarioId = req?.user?.sub ?? null;
    return this.cronogramaService.registrarDiasDescanso(proyectoId, dto, usuarioId);
  }

  // ─── HU-19: Listar días de descanso ────────────────────────────────────

  @Get('proyectos/:proyectoId/dias-descanso')
  // @RequierePermiso('proyectos', 'ver')
  @HttpCode(HttpStatus.OK)
  getDiasDescanso(@Param('proyectoId', ParseUUIDPipe) proyectoId: string) {
    return this.cronogramaService.getDiasDescanso(proyectoId);
  }

  // ─── HU-19: Eliminar un día de descanso ────────────────────────────────

  @Delete('proyectos/:proyectoId/dias-descanso/:diaId')
  // @RequierePermiso('cronograma', 'registrar_dias')
  @HttpCode(HttpStatus.OK)
  eliminarDiaDescanso(
    @Param('proyectoId', ParseUUIDPipe) proyectoId: string,
    @Param('diaId', ParseUUIDPipe) diaId: string,
  ) {
    return this.cronogramaService.eliminarDiaDescanso(proyectoId, diaId);
  }

  // ─── HU-20: Vista general de cronogramas ─────────────────────────────

  @Get('proyectos/:proyectoId/cronograma-completo')
  // @RequierePermiso('cronograma', 'ver')
  @HttpCode(HttpStatus.OK)
  getConsolidado(@Param('proyectoId', ParseUUIDPipe) proyectoId: string) {
    return this.cronogramaService.getConsolidadoByProyecto(proyectoId);
  }

  @Get('vista-general')
  // @RequierePermiso('cronograma', 'ver')
  @HttpCode(HttpStatus.OK)
  getVistaGeneral(
    @Query('sedeId') sedeId?: string,
    @Query('clienteId') clienteId?: string,
  ) {
    return this.cronogramaService.getConsolidadoProyectosActivos({
      sedeId,
      clienteId,
    });
  }
}
