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
  Delete,
  Param,
  Query,
  Body,
  Request,
  Response,
  UploadedFile,
  UseInterceptors,
  UseGuards,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  Header,
  BadRequestException,
} from '@nestjs/common';
import { RequiereModulo } from '../../common/guards/modulo-activo.guard';
import type { Response as ExpressResponse } from 'express';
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
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SoporteTecnicoGuard } from './guards/soporte-tecnico.guard';
import { EstadoEquipoGuard } from './guards/estado-equipo.guard';
// TODO: descomentar cuando auth esté listo
// import { JwtAuthGuard }      from '../auth/guards/jwt-auth.guard';
// import { UseGuards }         from '@nestjs/common';
// import { PermisosGuard, RequierePermiso } from '../../common/guards/permisos.guard';

/** Usuario admin en BD (temporal hasta usar req.user.sub con JWT) */
const USUARIO_SISTEMA_ID = 'f02f3ff3-ebdd-48b0-9192-8ec890f34d94';

// ─── Rutas /equipos — HU-01 ───────────────────────────────────────────────────

@RequiereModulo('equipos')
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
  @RequiereModulo('equipos', 'campo')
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
  @RequiereModulo('equipos', 'campo')
  @Get('serie/:numeroSerie')
  buscarPorNumeroSerie(
    @Param('numeroSerie') numeroSerie: string,
    @Query('proyecto_id') proyectoId?: string,
  ) {
    return this.equiposService.buscarPorNumeroSerie(numeroSerie, proyectoId);
  }

  // GET /equipos
  // GET /equipos?estadoCalibracion=vencida&page=1&limit=20
  // Lee `req.user` para aislar por programa: un usuario de Cerro Verde no debe
  // ver equipos asignados a proyectos de San Martín, y viceversa. Desde el
  // cierre de los endpoints públicos eso lo garantiza el `JwtAuthGuard` global
  // en todo el controller, no este guard.
  @UseGuards(JwtAuthGuard)
  @Get()
  listar(@Query() query: EquipoQueryDto, @Request() req: any) {
    return this.equiposService.listar(query, req.user?.rolNombre, req.user?.programaId ?? null);
  }

  // POST /equipos
  @Post()
  @HttpCode(HttpStatus.CREATED)
  crearEquipo(@Body() dto: CrearEquipoDto) {
    // TODO: reemplazar por req.user.sub cuando auth esté listo
    const usuarioId = USUARIO_SISTEMA_ID;
    return this.equiposService.crearEquipo(dto, usuarioId);
  }

  // GET /equipos/exportar
  // Respeta los filtros activos del dashboard (tipo, estado, ubicación, búsqueda).
  @Get('exportar')
  @Header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  async exportar(@Query() query: EquipoQueryDto, @Response() res: ExpressResponse) {
    const buffer = await this.equiposService.exportarEquipos(query);
    const fecha = new Date().toISOString().split('T')[0];
    res.setHeader('Content-Disposition', `attachment; filename="equipos_calibracion_${fecha}.xlsx"`);
    res.send(buffer);
  }

  // POST /equipos/importar
  @Post('importar')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('archivo', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  async importar(
    @UploadedFile() archivo: Express.Multer.File,
    @Request() req: { user?: { sub?: string } },
  ) {
    if (!archivo) {
      throw new BadRequestException('Debe adjuntar un archivo Excel.');
    }
    const usuarioId = req.user?.sub ?? USUARIO_SISTEMA_ID;
    return this.equiposService.importarEquipos(archivo, usuarioId);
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
  @UseGuards(JwtAuthGuard)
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
    // Usar el usuario autenticado si está disponible; de lo contrario null.
    // Evita violar la FK si el USUARIO_SISTEMA_ID no existe en la BD.
    const usuarioId = req.user?.sub ?? null;
    console.log(`[SIGMA:EquiposController:cargarCertificado] equipoId=${equipoId} usuarioId=${usuarioId ?? 'n/a'} archivo=${archivo?.originalname ?? 'n/a'}`);
    return this.equiposService.cargarCertificado(equipoId, dto, archivo, usuarioId);
  }

  // ─── HU-04: Último uso del equipo ───────────────────────────────────────────

  @Get(':id/ultimo-uso')
  getUltimoUso(@Param('id', ParseUUIDPipe) id: string) {
    return this.equiposService.getUltimoUso(id);
  }

  // ─── HU-04b: Historial de usos del equipo ───────────────────────────────────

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
  @UseGuards(EstadoEquipoGuard)
  actualizarEstado(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActualizarEstadoDto,
    @Request() req: { user?: { sub?: string } },
  ) {
    const usuarioId = req.user?.sub ?? USUARIO_SISTEMA_ID;
    return this.equiposService.actualizarEstado(id, dto, usuarioId);
  }

  // DELETE /equipos/:id
  @Delete(':id')
  @UseGuards(EstadoEquipoGuard)
  async eliminar(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: { user?: { sub?: string } },
  ) {
    const usuarioId = req.user?.sub ?? USUARIO_SISTEMA_ID;
    return this.equiposService.eliminarEquipo(id, usuarioId);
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

@RequiereModulo('equipos', 'cronograma')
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