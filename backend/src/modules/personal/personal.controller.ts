import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { PersonalService } from './personal.service';
import { QueryPersonalDto } from './dto/query-personal.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

/**
 * Routes:
 *   GET /personal
 *   GET /trabajadores
 *   GET /personal/resumen
 *
 * Query params:
 *   ?disponibilidad=disponible|asignado|gabinete|descanso|vacaciones|ausente|inactivo
 *   ?sedeId=<uuid>
 */
@UseGuards(JwtAuthGuard)
@Controller()
export class PersonalController {
  constructor(private readonly personalService: PersonalService) {}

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
}
