import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ParseUUIDPipe } from '@nestjs/common';
import { PersonalService } from './personal.service';
import { QueryPersonalDto } from './dto/query-personal.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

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
  constructor(private readonly personalService: PersonalService) { }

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

  /** GET /personal/:id/emo — EMO del trabajador con el ID dado */
  @Get('personal/:id/emo')
  getEmoPersonal(@Param('id', ParseUUIDPipe) id: string) {
    return this.personalService.getEmoPersonal(id);
  }
}
