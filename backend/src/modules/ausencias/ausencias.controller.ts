import {
  Controller,
  Post,
  Get,
  Patch,
  Param,
  Body,
  Request,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  Query,
  Res,
  ParseIntPipe,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { LiderProyectoGuard } from './guards/lider-proyecto.guard';
import { AusenciasService } from './ausencias.service';
import { AusenciasUrgenteService } from './ausencias-urgente.service';
import { AusenciasSyncService } from './ausencias-sync.service'; // HU-10
import { AusenciasHu10PanelService } from './ausencias-hu10-panel.service'; // HU-10
import { RrhhApiKeyGuard } from './guards/rrhh-api-key.guard'; // HU-10
import { CrearAusenciaDto } from './dto/crear-ausencia.dto';
import { SyncAusenciaRrhhDto } from './dto/sync-ausencia-rrhh.dto'; // HU-10
import { CrearAusenciaUrgenteDto } from './dto/crear-ausencia-urgente.dto';
import { PreviewAusenciaUrgenteDto } from './dto/preview-ausencia-urgente.dto';
import { ValidarLiderDto, AprobarRrhhDto } from './dto/flujo-aprobacion.dto';
import { RespaldoAusenciaFilePipe } from './pipes/respaldo-ausencia-file.pipe';
import { Public } from '../auth/decorators/public.decorator';
import { RequiereModulo } from '../../common/guards/modulo-activo.guard';

@Controller('ausencias')
export class AusenciasController {
  constructor(
    private readonly ausenciasService: AusenciasService,
    private readonly ausenciasUrgenteService: AusenciasUrgenteService,
    private readonly ausenciasSyncService: AusenciasSyncService, // HU-10
    private readonly ausenciasHu10PanelService: AusenciasHu10PanelService, // HU-10
  ) {}

  // HU-10: Webhook sincronización RRHH (API key, sin JWT)
  @Public()
  @Post('sync')
  @UseGuards(RrhhApiKeyGuard)
  @HttpCode(HttpStatus.OK)
  async syncFromRrhh(@Body() dto: SyncAusenciaRrhhDto) {
    return this.ausenciasSyncService.sincronizar(dto);
  }

  // HU-10: Contadores del panel de control
  @RequiereModulo('emergencias')
  @Get('control-panel')
  @UseGuards(JwtAuthGuard)
  async getControlPanelHu10() {
    return this.ausenciasHu10PanelService.getControlPanel();
  }

  // HU-10: Registro reciente para tabla
  @RequiereModulo('emergencias')
  @Get('registro-reciente')
  @UseGuards(JwtAuthGuard)
  async getRegistroRecienteHu10() {
    return this.ausenciasHu10PanelService.getRegistroReciente();
  }

  // HU-10: Historial de faltas de un monitorista (modal al clic en registro reciente)
  @RequiereModulo('emergencias')
  @Get('personal/:id/historial-faltas')
  @UseGuards(JwtAuthGuard)
  async getHistorialFaltasHu10(@Param('id', ParseUUIDPipe) id: string) {
    return this.ausenciasHu10PanelService.getHistorialFaltas(id);
  }

  /**
   * HU-44: Registrar permiso o vacaciones.
   * Solo Líder de Proyecto puede crear ausencias manualmente.
   * Estado inicial: pendiente_rrhh (bandeja RRHH).
   */
  @RequiereModulo('ausencias', 'personal', 'horas_extra')
  @Post()
  @UseGuards(JwtAuthGuard, LiderProyectoGuard)
  @HttpCode(HttpStatus.CREATED)
  async crear(
    @Body() dto: CrearAusenciaDto,
    @Request() req: { user?: { sub?: string } },
  ) {
    const usuarioId = req.user?.sub ?? '00000000-0000-0000-0000-000000000000';
    return this.ausenciasService.crear(dto, usuarioId);
  }

  /**
   * HU-45: Vista previa de impacto y reemplazos (sin guardar).
   */
  @RequiereModulo('emergencias')
  @Post('urgente/preview')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async previewUrgente(@Body() dto: PreviewAusenciaUrgenteDto) {
    return this.ausenciasUrgenteService.previewUrgente(
      dto.personalId,
      dto.fechaInicio,
      dto.fechaFin,
    );
  }

  /**
   * HU-45: Registrar ausencia por enfermedad o emergencia (bloqueo inmediato + impacto).
   */
  @RequiereModulo('emergencias')
  @Post('urgente')
  @UseGuards(JwtAuthGuard, LiderProyectoGuard)
  @HttpCode(HttpStatus.CREATED)
  async crearUrgente(
    @Body() dto: CrearAusenciaUrgenteDto,
    @Request() req: { user?: { sub?: string } },
  ) {
    const usuarioId = req.user?.sub ?? '00000000-0000-0000-0000-000000000000';
    return this.ausenciasUrgenteService.crearUrgente(dto, usuarioId);
  }

  /**
   * HU-45: Adjuntar certificado, correo o foto al registro de ausencia.
   */
  @RequiereModulo('emergencias')
  @Patch(':id/respaldo')
  @UseGuards(JwtAuthGuard, LiderProyectoGuard)
  @UseInterceptors(
    FileInterceptor('archivo', {
      storage: memoryStorage(),
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  async adjuntarRespaldo(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile(RespaldoAusenciaFilePipe) archivo: Express.Multer.File,
  ) {
    return this.ausenciasUrgenteService.adjuntarRespaldo(id, archivo);
  }

  /**
   * HU-46: Bandeja de solicitudes pendientes según rol.
   * Líder ve estado 'pendiente'. Administrador (RRHH) ve permiso/vacaciones en
   * pendiente, aprobado_lider o pendiente_rrhh.
   */
  @RequiereModulo('ausencias')
  @Get('bandeja')
  @UseGuards(JwtAuthGuard)
  async listarBandeja(
    @Request() req: { user?: { sub?: string; rolNombre?: string } },
  ) {
    const usuarioId = req.user?.sub ?? '00000000-0000-0000-0000-000000000000';
    const rolNombre = req.user?.rolNombre ?? '';
    return this.ausenciasService.listarBandeja(usuarioId, rolNombre);
  }

  /**
   * HU-46: Contador de solicitudes pendientes para badge.
   */
  @RequiereModulo('ausencias')
  @Get('bandeja/contador')
  @UseGuards(JwtAuthGuard)
  async contarPendientes(
    @Request() req: { user?: { sub?: string; rolNombre?: string } },
  ) {
    const usuarioId = req.user?.sub ?? '00000000-0000-0000-0000-000000000000';
    const rolNombre = req.user?.rolNombre ?? '';
    return { count: await this.ausenciasService.contarPendientes(usuarioId, rolNombre) };
  }

  /**
   * HU-46: Líder de Proyecto valida (aprueba o rechaza) una solicitud.
   */
  @RequiereModulo('ausencias')
  @Patch(':id/validar-lider')
  @UseGuards(JwtAuthGuard, LiderProyectoGuard)
  async validarLider(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ValidarLiderDto,
    @Request() req: { user?: { sub?: string } },
  ) {
    const usuarioId = req.user?.sub ?? '00000000-0000-0000-0000-000000000000';
    return this.ausenciasService.validarLider(id, dto, usuarioId);
  }

  /**
   * HU-46: RRHH (Administrador) aprueba o rechaza definitivamente una solicitud.
   */
  @RequiereModulo('ausencias')
  @Patch(':id/aprobar-rrhh')
  @UseGuards(JwtAuthGuard)
  async aprobarRrhh(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AprobarRrhhDto,
    @Request() req: { user?: { sub?: string; rolNombre?: string } },
  ) {
    const usuarioId = req.user?.sub ?? '00000000-0000-0000-0000-000000000000';
    const rolNombre = req.user?.rolNombre ?? '';
    if (rolNombre !== 'administrador') {
      return { statusCode: 403, message: 'Acceso denegado: se requiere rol Administrador (RRHH).' };
    }
    return this.ausenciasService.aprobarRrhh(id, dto, usuarioId);
  }

  /**
   * HU-46: Reporte mensual exportable a Excel.
   */
  @RequiereModulo('ausencias')
  @Get('reporte-mensual')
  @UseGuards(JwtAuthGuard)
  async reporteMensual(
    @Query('anio', ParseIntPipe) anio: number,
    @Query('mes', ParseIntPipe) mes: number,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.ausenciasService.reporteMensual(anio, mes);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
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
  @RequiereModulo('personal', 'horas_extra')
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
  @RequiereModulo('personal', 'horas_extra')
  @Get('personal/:id')
  async getAusenciasPorPersonal(@Param('id', ParseUUIDPipe) id: string) {
    return this.ausenciasService.getAusenciasPorPersonal(id);
  }
}
