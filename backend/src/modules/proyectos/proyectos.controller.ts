import {
  Controller,
  Post,
  Get,
  Patch,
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
import { DesignarEncargadoDto } from './dto/designar-encargado.dto';
import { UpdateSedeProyectoDto } from './dto/update-sede-proyecto.dto';
import { UpdateHeadcountProyectoDto } from './dto/update-headcount-proyecto.dto';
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
  async crear(@Body() dto: CreateProyectoDto, @Request() req: any) {
    const usuarioId = req?.user?.sub ?? null;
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
    return this.proyectosService.obtenerPersonalAsignado(id);
  }

  /**
   * PATCH /proyectos/:id/sede
   * Cambia la sede minera asociada al proyecto (catálogo activo).
   */
  @Patch(':id/headcount')
  @HttpCode(HttpStatus.OK)
  async actualizarHeadcount(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateHeadcountProyectoDto,
    @Request() req: any,
  ) {
    const usuarioId = req?.user?.sub ?? null;
    return this.proyectosService.actualizarHeadcount(id, dto, usuarioId);
  }

  @Patch(':id/sede')
  @HttpCode(HttpStatus.OK)
  async actualizarSede(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSedeProyectoDto,
    @Request() req: any,
  ) {
    const usuarioId = req?.user?.sub ?? null;
    return this.proyectosService.actualizarSede(id, dto, usuarioId);
  }

  /**
   * PATCH /proyectos/:id/personal/encargado
   * Designa un encargado/líder entre el personal ya asignado (solo uno).
   */
  @Patch(':id/personal/encargado')
  @HttpCode(HttpStatus.OK)
  async designarEncargado(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DesignarEncargadoDto,
    @Request() req: any,
  ) {
    const usuarioId = req?.user?.sub ?? null;
    return this.proyectosService.designarEncargado(id, dto.personalId ?? null, usuarioId);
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
    @Request() req: any,
  ) {
    const usuarioId = req?.user?.sub ?? null;
    return this.proyectosService.asignarPersonal(id, dto, usuarioId);
  }

  /**
   * POST /proyectos/:id/puntaje-lider — Requerimiento #15.
   * Registra el puntaje (0-5) del líder al cierre del proyecto.
   */
  @Post(':id/puntaje-lider')
  @HttpCode(HttpStatus.OK)
  async registrarPuntajeLider(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { puntaje: number; comentario?: string | null },
    @Request() req: any,
  ) {
    const usuarioId = req?.user?.sub ?? null;
    return this.proyectosService.registrarPuntajeLider(
      id,
      body.puntaje,
      body.comentario ?? null,
      usuarioId,
    );
  }
}