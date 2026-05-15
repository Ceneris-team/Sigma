// src/modules/equipos/equipos.controller.ts
import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  Patch,
  UploadedFile,
  UseInterceptors,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ActualizarEstadoDto } from './dto/actualizar-estado.dto';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { CrearEquipoDto } from './dto/crear-equipo.dto';
import { EquiposService } from './equipos.service';
import { EquipoQueryDto } from './dto/equipo-query.dto';
import { CargarCertificadoDto } from './dto/cargar-certificado.dto';
import { PdfFilePipe } from './pipes/pdf-file.pipe';

// TODO: descomentar cuando el módulo de auth esté listo
// import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
// import { UseGuards } from '@nestjs/common';
import {
  PermisosGuard,
  RequierePermiso,
} from '../../common/guards/permisos.guard';

@Controller('equipos')
// @UseGuards(JwtAuthGuard, PermisosGuard)
export class EquiposController {
  constructor(private readonly equiposService: EquiposService) {}

  // ── HU-01: Resumen de calibración para las tarjetas del dashboard ─────────
  // IMPORTANTE: esta ruta debe ir ANTES de `:id` para que NestJS no interprete
  // "calibracion" como un UUID y lo pase al ParseUUIDPipe del siguiente endpoint.
  //
  // GET /equipos/calibracion/resumen
  // Devuelve: { vigente, por_vencer, vencida, sin_certificado, total }
  @Get('calibracion/resumen')
  // @RequierePermiso('equipos', 'ver')
  getResumenCalibracion() {
    return this.equiposService.getResumenCalibracion();
  }


  // GET /equipos/tipos
  @Get('tipos')
  getTiposEquipo() {
    return this.equiposService.getTiposEquipo();
  }
  // ── HU-01: Lista de equipos con filtros y paginación ──────────────────────
  // El frontend envía ?estadoCalibracion=vencida&page=1&limit=20
  // Cuando el usuario hace click en una tarjeta, el frontend solo cambia el
  // parámetro estadoCalibracion en la URL y re-llama este mismo endpoint.
  //
  // GET /equipos
  // GET /equipos?estadoCalibracion=vencida
  // GET /equipos?busqueda=SL-001&page=2
  @Get()
  // @RequierePermiso('equipos', 'ver')
  listar(@Query() query: EquipoQueryDto) {
    return this.equiposService.listar(query);
  }
  @Get('tipos')
  listarTipos() {
    return this.equiposService.listarTipos();
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  crearEquipo(@Body() dto: CrearEquipoDto) {
    const usuarioId = '11111111-0001-0001-0001-000000000001';
    return this.equiposService.crearEquipo(dto, usuarioId);
  }

  // ─── HU-03: Actualizar estado de operatividad y ubicación ─────────────────
  // Solo soporte_tecnico tiene permiso equipos.editar
  // PATCH /equipos/:id/estado
  @Patch(':id/estado')
  // @RequierePermiso('equipos', 'editar')
  actualizarEstado(
    @Param('id', ParseUUIDPipe) equipoId: string,
    @Body() dto: ActualizarEstadoDto,
  ) {
    const usuarioId = '11111111-0001-0001-0001-000000000001';
    return this.equiposService.actualizarEstado(equipoId, dto, usuarioId);
  }

  // ─── HU-03: Historial de cambios de estado ────────────────────────────────
  // GET /equipos/:id/historial-estado
  @Get(':id/historial-estado')
  // @RequierePermiso('equipos', 'ver')
  getHistorialEstado(@Param('id', ParseUUIDPipe) equipoId: string) {
    return this.equiposService.getHistorialEstado(equipoId);
  }

  // GET /equipos/:id
  @Get(':id')
  // @RequierePermiso('equipos', 'ver')
  obtenerPorId(@Param('id', ParseUUIDPipe) id: string) {
    return this.equiposService.obtenerPorId(id);
  }

  // GET /equipos/:id/certificados
  @Get(':id/certificados')
  // @RequierePermiso('equipos', 'ver')
  getHistorial(@Param('id', ParseUUIDPipe) id: string) {
    return this.equiposService.getHistorialCertificados(id);
  }

  // GET /equipos/:id/certificados/vigente
  @Get(':id/certificados/vigente')
  // @RequierePermiso('equipos', 'ver')
  getCertificadoVigente(@Param('id', ParseUUIDPipe) id: string) {
    return this.equiposService.getCertificadoVigente(id);
  }

  // POST /equipos/:id/certificados
  @Post(':id/certificados')
  // @RequierePermiso('equipos', 'calibracion_cargar')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('archivo', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  cargarCertificado(
    @Param('id', ParseUUIDPipe) equipoId: string,
    @Body() dto: CargarCertificadoDto,
    @UploadedFile(new PdfFilePipe()) archivo: Express.Multer.File,
  ) {
    // TODO: reemplazar por req.user.sub cuando auth esté listo
    const usuarioId = '11111111-0001-0001-0001-000000000001';
    return this.equiposService.cargarCertificado(
      equipoId,
      dto,
      archivo,
      usuarioId,
    );
  }
}