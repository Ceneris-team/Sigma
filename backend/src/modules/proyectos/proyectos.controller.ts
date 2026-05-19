import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  Request,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ProyectosService } from './proyectos.service';
import { CreateProyectoDto } from './dto/create-proyecto.dto';
import { AsignarPersonalDto } from './dto/asignar-personal.dto';
import {
  PermisosGuard,
  RequierePermiso,
} from '../../common/guards/permisos.guard';
import { Public } from '../auth/decorators/public.decorator';

@Public()
@Controller('proyectos')
export class ProyectosController {
  constructor(private readonly proyectosService: ProyectosService) {}

  /**
   * HU-12: Crear nuevo proyecto en el cronograma
   * POST /proyectos
   */
  @Post()
  // @UseGuards(JwtAuthGuard, PermisosGuard)
  // @RequierePermiso('proyectos', 'crear')
  @HttpCode(HttpStatus.CREATED)
  async crear(@Body() dto: CreateProyectoDto) {
    // TODO: reemplazar por req.user.sub cuando auth esté listo
    const usuarioId = '00000000-0000-0000-0000-000000000000';
    return this.proyectosService.crear(dto, usuarioId);
  }

  /**
   * GET /proyectos — lista para vista cronograma general
   */
  @Get()
  // @RequierePermiso('proyectos', 'ver')
  async listar() {
    return this.proyectosService.listar();
  }

  /**
   * GET /proyectos/:id — detalle de un proyecto
   */
  @Get(':id')
  // @RequierePermiso('proyectos', 'ver')
  async obtenerPorId(@Param('id', ParseUUIDPipe) id: string) {
    return this.proyectosService.obtenerPorId(id);
  }

  /**
   * GET /proyectos/:id/personal/disponible
   * HU-14 / SM120: Listado de personal activo con elegibilidad para el proyecto.
   * Incluye motivo de bloqueo para no elegibles.
   */
  @Get(':id/personal/disponible')
  async obtenerPersonalElegible(@Param('id', ParseUUIDPipe) id: string) {
    const data = await this.proyectosService.obtenerPersonalElegible(id);
    return { data };
  }

  /**
   * GET /proyectos/:id/personal
   * HU-14: Listar trabajadores actualmente asignados al proyecto.
   */
  @Get(':id/personal')
  async obtenerPersonalAsignado(@Param('id', ParseUUIDPipe) id: string) {
    const data = await this.proyectosService.obtenerPersonalAsignado(id);
    return { data };
  }

  /**
   * POST /proyectos/:id/personal
   * HU-14 / SM118: Asignar trabajadores disponibles a un proyecto.
   * SM119: Valida EMO vigente, ausencias y conflictos de asignación.
   */
  @Post(':id/personal')
  @HttpCode(HttpStatus.CREATED)
  async asignarPersonal(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AsignarPersonalDto,
  ) {
    const usuarioId = '00000000-0000-0000-0000-000000000000';
    return this.proyectosService.asignarPersonal(id, dto, usuarioId);
  }
}