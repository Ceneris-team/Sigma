import { Controller, Get, Post, Put, Delete, Param, Query, Body, Request, UseGuards, UseInterceptors, UploadedFile, HttpCode, HttpStatus } from '@nestjs/common';
import { ParseUUIDPipe } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { PersonalService } from './personal.service';
import { HabilitacionesService } from './habilitaciones.service';
import { QueryPersonalDto } from './dto/query-personal.dto';
import { QueryDisponibilidadPeriodoDto } from './dto/query-disponibilidad-periodo.dto';
import { QueryHabilitacionesDto } from './dto/query-habilitaciones.dto';
import { GuardarHabilitacionDto } from './dto/guardar-habilitacion.dto';
import { CreateJornadaCampoDto } from './dto/create-jornada-campo.dto';
import { CreateAjusteDescansoDto } from './dto/create-ajuste-descanso.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CenerisDbService } from '../emos-sync/services/ceneris-db.service';
import { PdfFilePipe } from '../equipos/pipes/pdf-file.pipe';
import { USUARIO_PLACEHOLDER_ID } from '../../common/usuario-sistema';

/**
 * Routes:
 *   GET /personal              → listado con filtros de disponibilidad y sede
 *   GET /trabajadores          → alias de /personal
 *   GET /personal/resumen      → conteo por estado
 *   GET /personal/emos         → estado EMO de todo el personal activo
 *   GET /personal/emos/resumen → resumen de EMOs (aptos, por vencer, etc.)
 *   GET /personal/:id/habilitaciones → HU-08 habilitaciones por sede
 *   POST/PUT /personal/:id/habilitaciones → carga y renovación (RRHH / Soporte)
 *   GET /personal/:id/emo      → EMO de un trabajador específico
 */
@UseGuards(JwtAuthGuard)
@Controller()
export class PersonalController {
  constructor(
    private readonly personalService: PersonalService,
    private readonly habilitacionesService: HabilitacionesService,
    private readonly cenerisDbService: CenerisDbService,
  ) { }

  /**
   * GET /personal
   * GET /trabajadores
   * SM-81: Retorna listado de personal activo con filtros de disponibilidad y sede.
   * SM-83: Solo retorna personal activo (activo = true).
   */
  @Get(['personal', 'trabajadores'])
  findAll(@Query() query: QueryPersonalDto) {
    return this.personalService.findAll(query);
  }

  /** GET /personal/resumen */
  @Get('personal/resumen')
  getResumen() {
    return this.personalService.getResumen();
  }

  /**
   * GET /personal/disponibilidad?desde=&hasta=&sedeId=&soloDisponibles=
   * Planificación: quién está disponible en un periodo (ausencias, descansos, proyectos).
   */
  @Get('personal/disponibilidad')
  consultarDisponibilidadPeriodo(@Query() query: QueryDisponibilidadPeriodoDto) {
    return this.personalService.consultarDisponibilidadPeriodo(query);
  }

  /** GET /personal/emos */
  @Get('personal/emos')
  getEmosPersonal() {
    return this.personalService.getEmosPersonal();
  }

  /** GET /personal/emos/resumen */
  @Get('personal/emos/resumen')
  getEmosResumen() {
    return this.personalService.getEmosResumen();
  }

  /** GET /personal/alertas — historial de alertas de vencimiento EMO (HU-11) */
  @Get('personal/alertas')
  getAlertas() {
    return this.personalService.getAlertas();
  }

  /**
   * GET /personal/ceneris
   * Trabajadores desde Ceneris (debe ir antes de :id).
   */
  @Get('personal/ceneris')
  getTrabajadoresCeneris(@Query('todos') todos?: string) {
    const soloActivos = todos !== 'true';
    return this.cenerisDbService.getTrabajadores(soloActivos);
  }

  // ── Búsqueda para autocompletado de fichas ─────────────────────────────────

  /**
   * GET /personal/buscar?query=xxx
   * Búsqueda libre por nombre, apellido o DNI (para autocompletar ficha).
   */
  @Get('personal/buscar')
  buscar(@Query('query') query: string) {
    return this.personalService.buscar(query);
  }

  /**
   * GET /personal/buscar/:dni
   * Busca un trabajador exacto por DNI para autocompletar.
   */
  @Get('personal/buscar/:dni')
  buscarPorDni(@Param('dni') dni: string) {
    return this.personalService.buscarPorDni(dni);
  }

  // ── HU-08: Habilitaciones por persona ───────────────────────────────────────

  /** GET /personal/:id/habilitaciones */
  @Get('personal/:id/habilitaciones')
  getHabilitaciones(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: QueryHabilitacionesDto,
  ) {
    return this.habilitacionesService.getHabilitacionesPorPersonal(id, query);
  }

  /** POST /personal/:id/habilitaciones — carga inicial o nuevo documento */
  @Post('personal/:id/habilitaciones')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('archivo', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  crearHabilitacion(
    @Param('id', ParseUUIDPipe) personalId: string,
    @Body() dto: GuardarHabilitacionDto,
    @UploadedFile(new PdfFilePipe()) archivo: Express.Multer.File,
  ) {
    const usuarioId = USUARIO_PLACEHOLDER_ID;
    return this.habilitacionesService.crearHabilitacion(
      personalId,
      dto,
      archivo,
      usuarioId,
    );
  }

  /** PUT /personal/:id/habilitaciones/:habilitacionId — renovación */
  @Put('personal/:id/habilitaciones/:habilitacionId')
  @UseInterceptors(
    FileInterceptor('archivo', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  renovarHabilitacion(
    @Param('id', ParseUUIDPipe) personalId: string,
    @Param('habilitacionId', ParseUUIDPipe) habilitacionId: string,
    @Body() dto: GuardarHabilitacionDto,
    @UploadedFile(new PdfFilePipe()) archivo: Express.Multer.File,
  ) {
    const usuarioId = USUARIO_PLACEHOLDER_ID;
    return this.habilitacionesService.renovarHabilitacion(
      personalId,
      habilitacionId,
      dto,
      archivo,
      usuarioId,
    );
  }

  /** GET /personal/:id — Detalle completo de un trabajador */
  @Get('personal/:id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.personalService.findOne(id);
  }

  /** GET /personal/:id/emo */
  @Get('personal/:id/emo')
  getEmoPersonal(@Param('id', ParseUUIDPipe) id: string) {
    return this.personalService.getEmoPersonal(id);
  }

  /** GET /personal/:id/emos */
  @Get('personal/:id/emos')
  getEmosPorPersonal(@Param('id', ParseUUIDPipe) id: string) {
    return this.personalService.getEmosPorPersonal(id);
  }

  // ── HU-09 SM-143: Jornadas de campo ───────────────────────────────────────

  /** POST /jornadas-campo — Registrar día de campo. */
  @Post('jornadas-campo')
  @HttpCode(HttpStatus.CREATED)
  registrarJornada(@Body() dto: CreateJornadaCampoDto, @Request() req: any) {
    const usuarioId = req.user?.sub ?? null;
    return this.personalService.registrarJornadaCampo(dto, usuarioId);
  }

  /** POST /ajustes-descanso — Ajuste manual excepcional con motivo obligatorio. */
  @Post('ajustes-descanso')
  @HttpCode(HttpStatus.CREATED)
  registrarAjuste(@Body() dto: CreateAjusteDescansoDto, @Request() req: any) {
    const usuarioId = req.user?.sub ?? null;
    return this.personalService.registrarAjusteDescanso(dto, usuarioId);
  }

  /** DELETE /personal/:id/jornadas/:proyectoId — elimina todas las jornadas de un proyecto para reemplazarlas */
  @Delete('personal/:id/jornadas/:proyectoId')
  limpiarJornadas(
    @Param('id', ParseUUIDPipe) personalId: string,
    @Param('proyectoId', ParseUUIDPipe) proyectoId: string,
  ) {
    return this.personalService.limpiarJornadasProyecto(personalId, proyectoId);
  }

  /** GET /personal/:id/jornadas — Historial de jornadas de campo del monitorista. */
  @Get('personal/:id/jornadas')
  getJornadas(@Param('id', ParseUUIDPipe) id: string) {
    return this.personalService.getJornadasPorPersonal(id);
  }

  /** GET /personal/:id/saldo-descanso — Saldo acumulado y período proyectado de descanso. */
  @Get('personal/:id/saldo-descanso')
  getSaldoDescanso(@Param('id', ParseUUIDPipe) id: string) {
    return this.personalService.getSaldoDescanso(id);
  }
}
