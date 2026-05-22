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
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { LiderProyectoGuard } from './guards/lider-proyecto.guard';
import { AusenciasService } from './ausencias.service';
import { AusenciasUrgenteService } from './ausencias-urgente.service';
import { CrearAusenciaDto } from './dto/crear-ausencia.dto';
import { CrearAusenciaUrgenteDto } from './dto/crear-ausencia-urgente.dto';
import { PreviewAusenciaUrgenteDto } from './dto/preview-ausencia-urgente.dto';
import { RespaldoAusenciaFilePipe } from './pipes/respaldo-ausencia-file.pipe';
import { Public } from '../auth/decorators/public.decorator';

@Controller('ausencias')
export class AusenciasController {
  constructor(
    private readonly ausenciasService: AusenciasService,
    private readonly ausenciasUrgenteService: AusenciasUrgenteService,
  ) {}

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
    @Request() req: { user?: { sub?: string } },
  ) {
    const usuarioId = req.user?.sub ?? '00000000-0000-0000-0000-000000000000';
    return this.ausenciasService.crear(dto, usuarioId);
  }

  /**
   * HU-45: Vista previa de impacto y reemplazos (sin guardar).
   */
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
