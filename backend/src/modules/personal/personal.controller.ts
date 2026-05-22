import { Controller, Get, Post, Param, Query, Body, Request, UseGuards, HttpCode, HttpStatus } from '@nestjs/common';
import { ParseUUIDPipe } from '@nestjs/common';
import { PersonalService } from './personal.service';
import { QueryPersonalDto } from './dto/query-personal.dto';
import { CreateJornadaCampoDto } from './dto/create-jornada-campo.dto';
import { CreateAjusteDescansoDto } from './dto/create-ajuste-descanso.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CenerisDbService } from '../emos-sync/services/ceneris-db.service';

/**
 * Routes:
 *   GET /personal              → listado con filtros de disponibilidad y sede
 *   GET /trabajadores          → alias de /personal
 *   GET /personal/resumen      → conteo por estado
 *   GET /personal/emos         → estado EMO de todo el personal activo
 *   GET /personal/emos/resumen → resumen de EMOs (aptos, por vencer, etc.)
 *   GET /personal/:id/emo      → EMO de un trabajador específico
 */
@UseGuards(JwtAuthGuard)
@Controller()
export class PersonalController {
  constructor(
    private readonly personalService: PersonalService,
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

  /**
   * GET /personal/resumen
   * Conteo por estado — útil para los badges del dashboard.
   */
  @Get('personal/resumen')
  getResumen() {
    return this.personalService.getResumen();
  }

  /** GET /personal/emos — estado EMO de todo el personal activo */
  @Get('personal/emos')
  getEmosPersonal() {
    return this.personalService.getEmosPersonal();
  }

  /** GET /personal/emos/resumen — resumen agregado de EMOs */
  @Get('personal/emos/resumen')
  getEmosResumen() {
    return this.personalService.getEmosResumen();
  }

  /** GET /personal/alertas — historial de alertas de vencimiento EMO (HU-11) */
  @Get('personal/alertas')
  getAlertas() {
    return this.personalService.getAlertas();
  }

  /** GET /personal/:id — Detalle completo de un trabajador (info, EMO, proyecto) */
  @Get('personal/:id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.personalService.findOne(id);
  }

  /** GET /personal/:id/emo — EMO vigente del trabajador con el ID dado */
  @Get('personal/:id/emo')
  getEmoPersonal(@Param('id', ParseUUIDPipe) id: string) {
    return this.personalService.getEmoPersonal(id);
  }

  /** GET /personal/:id/emos — historial completo de EMOs del trabajador */
  @Get('personal/:id/emos')
  getEmosPorPersonal(@Param('id', ParseUUIDPipe) id: string) {
    return this.personalService.getEmosPorPersonal(id);
  }

  /**
   * GET /personal/ceneris
   * Retorna los trabajadores activos desde la base de datos externa Ceneris (Render).
   * Query param: ?todos=true para incluir inactivos.
   */
  @Get('personal/ceneris')
  getTrabajadoresCeneris(@Query('todos') todos?: string) {
    const soloActivos = todos !== 'true';
    return this.cenerisDbService.getTrabajadores(soloActivos);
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
