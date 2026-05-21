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
  Param,
  Query,
  Body,
  Request,
  UploadedFile,
  UseInterceptors,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import { EquiposService }       from './equipos.service';
import { EquipoQueryDto }       from './dto/equipo-query.dto';
import { CargarCertificadoDto } from './dto/cargar-certificado.dto';
import { CrearEquipoDto }       from './dto/crear-equipo.dto';
import { AsignarEquiposDto }    from './dto/asignar-equipos.dto';
import { TIPOS_UBICACION }      from './dto/tipo-ubicacion.enum';
import { PdfFilePipe }          from './pipes/pdf-file.pipe';
import { Public }               from '../auth/decorators/public.decorator';

// TODO: descomentar cuando auth esté listo
// import { JwtAuthGuard }      from '../auth/guards/jwt-auth.guard';
// import { UseGuards }         from '@nestjs/common';
// import { PermisosGuard, RequierePermiso } from '../../common/guards/permisos.guard';

/** Usuario admin en BD (temporal hasta usar req.user.sub con JWT) */
const USUARIO_SISTEMA_ID = 'f02f3ff3-ebdd-48b0-9192-8ec890f34d94';

// ─── Rutas /equipos — HU-01 ───────────────────────────────────────────────────

@Public()
@Controller('equipos')
export class EquiposController {
  constructor(private readonly equiposService: EquiposService) {}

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
  ) {
    // TODO: reemplazar por req.user.sub cuando auth esté listo
    const usuarioId = USUARIO_SISTEMA_ID;
    return this.equiposService.cargarCertificado(equipoId, dto, archivo, usuarioId);
  }
}

// ─── Rutas /proyectos/:proyectoId/equipos — HU-13 ────────────────────────────
//
// Separado en su propio @Controller para evitar conflictos de rutas con
// el controller de /equipos/:id. Ambos controllers usan el mismo EquiposService.
//
// Registrar en EquiposModule:
//   controllers: [EquiposController, ProyectoEquiposController]

@Public()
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
  // @RequierePermiso('proyectos', 'asignar_recursos')
  asignar(
    @Param('proyectoId') proyectoId: string,
    @Body() dto: AsignarEquiposDto,
    @Request() req: any,
  ) {
    // TODO: reemplazar por req.user.sub cuando auth esté listo
    const usuarioId = req?.user?.sub ?? USUARIO_SISTEMA_ID;
    return this.equiposService.asignarEquipos(proyectoId, dto, usuarioId);
  }

  /**
   * HU-13 — Equipos actualmente asignados al proyecto (fecha_devolucion IS NULL).
   *
   * GET /proyectos/:proyectoId/equipos
   */
  @Get()
  // @RequierePermiso('proyectos', 'ver')
  listarAsignados(@Param('proyectoId') proyectoId: string) {
    return this.equiposService.listarAsignadosAlProyecto(proyectoId);
  }
}