// src/modules/equipos/equipos.controller.ts
//
// Este controller mantiene TODAS las rutas existentes de HU-01 bajo /equipos
// y agrega las rutas de HU-13 bajo /proyectos/:proyectoId/equipos.
//
// IMPORTANTE: NestJS resuelve rutas por el prefijo del @Controller.
// Las rutas de HU-13 usan un prefijo distinto para no colisionar con las
// rutas existentes de /equipos/:id.

import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Query,
  Body,
  Request,
  UploadedFile,
  UseInterceptors,
  UseGuards,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import { EquiposService } from './equipos.service';
import { CalibracionAlertService } from './services/calibracion-alert.service';
import { EquipoQueryDto } from './dto/equipo-query.dto';
import { CargarCertificadoDto } from './dto/cargar-certificado.dto';
import { CrearEquipoDto } from './dto/crear-equipo.dto';
import { AsignarEquiposDto } from './dto/asignar-equipos.dto';
import { ActualizarEstadoDto } from './dto/actualizar-estado.dto';
import { TIPOS_UBICACION } from './dto/tipo-ubicacion.enum';
import { RegistrarDevolucionDto } from './dto/registrar-devolucion.dto';
import { PdfFilePipe } from './pipes/pdf-file.pipe';
import { Public } from '../auth/decorators/public.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SoporteTecnicoGuard } from './guards/soporte-tecnico.guard';
// TODO: descomentar cuando auth esté listo
// import { JwtAuthGuard }      from '../auth/guards/jwt-auth.guard';
// import { UseGuards }         from '@nestjs/common';
// import { PermisosGuard, RequierePermiso } from '../../common/guards/permisos.guard';

/** Usuario admin en BD (temporal hasta usar req.user.sub con JWT) */
// FIX: UUID anterior no existía en BD. Usamos el ID de jos (cjjosmer@gmail.com)
// que es el usuario principal del sistema según el dump SQL.
const USUARIO_SISTEMA_ID = '57ac6c89-32d9-42de-9398-f8a563d26ef3';

// ─── Rutas /equipos — HU-01 ───────────────────────────────────────────────────

@Public()
@Controller('equipos')
export class EquiposController {
  constructor(
    private readonly equiposService: EquiposService,
    private readonly calibracionAlertService: CalibracionAlertService,
  ) {}

  // GET /equipos/calibracion/resumen
  // IMPORTANTE: debe ir ANTES de `:id` para que NestJS no lo interprete como UUID
  @Get('calibracion/resumen')
  getResumenCalibracion() {
    return this.equiposService.getResumenCalibracion();
  }

  // GET /equipos/tipos
  @Get('tipos')
  getTiposEquipo() {
    return this.equiposService.getTiposEquipo();
  }

  // GET /equipos/ubicaciones
  @Get('ubicaciones')
  getTiposUbicacion() {
    return { data: TIPOS_UBICACION };
  }

// GET /equipos/buscar-serial/:numeroSerie — para autocompletar en fichas
  // IMPORTANTE: debe ir ANTES de :id para no colisionar
  @Get('buscar-serial/:numeroSerie')
  buscarPorSerial(@Param('numeroSerie') numeroSerie: string) {
    return this.equiposService.buscarPorSerial(numeroSerie);
  }

  /** Búsqueda exacta por serie (ficha Dosimetría / campo). */
  @Get('serie/:numeroSerie')
  buscarPorNumeroSerie(
    @Param('numeroSerie') numeroSerie: string,
    @Query('proyecto_id') proyectoId?: string,
  ) {
    return this.equiposService.buscarPorNumeroSerie(numeroSerie, proyectoId);
  }

  // GET /equipos
  // GET /equipos?estadoCalibracion=vencida&page=1&limit=20
  @Get()
  listar(@Query() query: EquipoQueryDto) {
    return this.equiposService.listar(query);
  }

  // POST /equipos
  @Post()
  @HttpCode(HttpStatus.CREATED)
  crearEquipo(@Body() dto: CrearEquipoDto) {
    // TODO: reemplazar por req.user.sub cuando auth esté listo
    const usuarioId = USUARIO_SISTEMA_ID;
    return this.equiposService.crearEquipo(dto, usuarioId);
  }

  // GET /equipos/:id
  @Get(':id')
  obtenerPorId(@Param('id', ParseUUIDPipe) id: string) {
    return this.equiposService.obtenerPorId(id);
  }

  // GET /equipos/:id/certificados
  @Get(':id/certificados')
  getHistorial(@Param('id', ParseUUIDPipe) id: string) {
    return this.equiposService.getHistorialCertificados(id);
  }

  // GET /equipos/:id/certificados/vigente
  @Get(':id/certificados/vigente')
  getCertificadoVigente(@Param('id', ParseUUIDPipe) id: string) {
    return this.equiposService.getCertificadoVigente(id);
  }

  // POST /equipos/:id/certificados
  @Post(':id/certificados')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('archivo', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  cargarCertificado(
    @Param('id', new ParseUUIDPipe({ version: '4' })) equipoId: string,
    @Body() dto: CargarCertificadoDto,
    @UploadedFile(new PdfFilePipe()) archivo: Express.Multer.File,
    @Request() req: any,
  ) {
    // TODO: reemplazar por req.user.sub cuando auth esté listo
    const usuarioId = USUARIO_SISTEMA_ID;
    return this.equiposService.cargarCertificado(equipoId, dto, archivo, usuarioId);
  }

  // ─── HU-04: Último uso del equipo ───────────────────────────────────────────

  @Public()
  @Get(':id/ultimo-uso')
  getUltimoUso(@Param('id', ParseUUIDPipe) id: string) {
    return this.equiposService.getUltimoUso(id);
  }

  // ─── HU-04b: Historial de usos del equipo ───────────────────────────────────

  @Public()
  @Get(':id/historial-usos')
  getHistorialUsos(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: { page?: number; limit?: number; desde?: string; hasta?: string; proyecto?: string },
  ) {
    return this.equiposService.getHistorialUsos(id, query);
  }

  // GET /equipos/alertas/calibracion
  @Get('alertas/calibracion')
  getAlertasCalibracion() {
    return this.calibracionAlertService.listarAlertasActivas();
  }

  // PATCH /equipos/:id/estado
  @Patch(':id/estado')
  @UseGuards(JwtAuthGuard, SoporteTecnicoGuard)
  actualizarEstado(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActualizarEstadoDto,
    @Request() req: { user?: { sub?: string } },
  ) {
    const usuarioId = req.user?.sub ?? USUARIO_SISTEMA_ID;
    return this.equiposService.actualizarEstado(id, dto, usuarioId);
  }

  // GET /equipos/:id/historial-estado
  @Get(':id/historial-estado')
  getHistorialEstado(@Param('id', ParseUUIDPipe) id: string) {
    return this.equiposService.getHistorialEstado(id);
  }

  // PATCH /equipos/alertas/calibracion/:id/leer
  @Patch('alertas/calibracion/:id/leer')
  @HttpCode(HttpStatus.NO_CONTENT)
  marcarAlertaLeida(@Param('id', ParseUUIDPipe) id: string) {
    return this.calibracionAlertService.marcarLeida(id);
  }

  // POST /equipos/alertas/calibracion/forzar-verificacion — solo para dev, quitar antes de producción
  @Post('alertas/calibracion/forzar-verificacion')
  async forzarVerificacion() {
    await this.calibracionAlertService.verificarYEnviarAlertas();
    return { message: 'Verificación ejecutada' };
  }
}

// ─── Rutas /proyectos/:proyectoId/equipos — HU-13 ────────────────────────────
//
// Separado en su propio @Controller para evitar conflictos de rutas con
// el controller de /equipos/:id. Ambos controllers usan el mismo EquiposService.
//
// Registrar en EquiposModule:
//   controllers: [EquiposController, ProyectoEquiposController]

@Controller('proyectos/:proyectoId/equipos')
export class ProyectoEquiposController {
  constructor(private readonly equiposService: EquiposService) {}

  /**
   * HU-13 — Listado de equipos con flag de disponibilidad y motivo de bloqueo.
   * Incluye todos los equipos activos; los no disponibles vienen con motivoBloqueo.
   *
   * GET /proyectos/:proyectoId/equipos/disponibles
   */
  @Get('disponibles')
  @UseGuards(JwtAuthGuard)
  // @RequierePermiso('proyectos', 'ver')
  listarDisponibles(
    @Param('proyectoId') proyectoId: string,
  ) {
    return this.equiposService.listarDisponiblesParaProyecto(proyectoId);
  }

  /**
   * HU-13 — Asignar uno o varios equipos al proyecto.
   * Valida las 3 condiciones: operativo + calibración vigente + sin solapamiento.
   * Actualiza equipos.ubicacion (por defecto CAMPO al asignar a proyecto).
   *
   * Roles permitidos: lider_proyecto, administrador
   *
   * POST /proyectos/:proyectoId/equipos
   * Body: { equipoIds: string[] }
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(JwtAuthGuard)
  // @RequierePermiso('proyectos', 'asignar_recursos')
  asignar(
    @Param('proyectoId') proyectoId: string,
    @Body() dto: AsignarEquiposDto,
    @Request() req: any,
  ) {
    const usuarioId = req?.user?.sub ?? USUARIO_SISTEMA_ID;
    return this.equiposService.asignarEquipos(proyectoId, dto, usuarioId);
  }

  /**
   * HU-13 — Equipos actualmente asignados al proyecto (fecha_devolucion IS NULL).
   *
   * GET /proyectos/:proyectoId/equipos
   */
  @Get()
  @UseGuards(JwtAuthGuard)
  // @RequierePermiso('proyectos', 'ver')
  listarAsignados(@Param('proyectoId') proyectoId: string) {
    return this.equiposService.listarAsignadosAlProyecto(proyectoId);
  }

  /**
   * HU-04 — Registrar devolución de un equipo.
   * Solo Soporte Técnico puede ejecutar esta acción.
   *
   * PATCH /proyectos/:proyectoId/equipos/:asignacionId/devolver
   */
  @Patch(':asignacionId/devolver')
  @UseGuards(JwtAuthGuard, SoporteTecnicoGuard)
  async registrarDevolucion(
    @Param('asignacionId', ParseUUIDPipe) asignacionId: string,
    @Body() dto: RegistrarDevolucionDto,
    @Request() req: any,
  ) {
    const usuarioId = req.user?.sub ?? '00000000-0000-0000-0000-000000000000';
    return this.equiposService.registrarDevolucion(asignacionId, dto, usuarioId);
  }
}