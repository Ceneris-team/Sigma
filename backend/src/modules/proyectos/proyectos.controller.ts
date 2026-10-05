import {
  Controller,
  Post,
  Get,
  Patch,
  Delete,
  Query,
  Param,
  Body,
  Request,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ProyectosService } from './proyectos.service';
import { CreateProyectoDto } from './dto/create-proyecto.dto';
import { CrearProyectoProgramaDto } from './dto/crear-proyecto-programa.dto';
import { ActualizarProyectoBasicoDto } from './dto/actualizar-proyecto-basico.dto';
import { AsignarPersonalDto } from './dto/asignar-personal.dto';
import { DesignarEncargadoDto } from './dto/designar-encargado.dto';
import { CerrarProyectoDto } from './dto/cerrar-proyecto.dto';
import { RegistrarPuntajeLiderDto } from './dto/registrar-puntaje-lider.dto';
import { UpdateSedeProyectoDto } from './dto/update-sede-proyecto.dto';
import { UpdateHeadcountProyectoDto } from './dto/update-headcount-proyecto.dto';
import { ChangeEstadoProyectoDto } from './dto/change-estado-proyecto.dto';
import {
  PermisosGuard,
  RequierePermiso,
} from '../../common/guards/permisos.guard';
import { RequiereModulo } from '../../common/guards/modulo-activo.guard';

@Controller('proyectos')
export class ProyectosController {
  constructor(private readonly proyectosService: ProyectosService) {}

  /**
   * HU-12: Crear nuevo proyecto en el cronograma
   * POST /proyectos — alta de un subproyecto, con el código de la plantilla
   * del programa (0099). Módulo `subproyectos` (0100): cronograma, metas y
   * comercial, que también crean desde aquí, dependen de él.
   */
  @RequiereModulo('subproyectos')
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
   * GET /proyectos/completados — proyectos cerrados con evaluación de liderazgo
   */
  @RequiereModulo('cronograma')
  @Get('completados')
  async listarCompletados() {
    return this.proyectosService.listarCompletados();
  }

  /**
   * GET /proyectos/resumen-cliente?nombre=... — conteo de subproyectos activos
   * del cliente que coincide con `nombre`, y del catálogo activo de agentes
   * de higiene (global). Usado por el selector de espacios (Sigma).
   */
  @Get('resumen-cliente')
  async resumenPorCliente(@Query('nombre') nombre: string) {
    return this.proyectosService.obtenerResumenPorCliente(nombre ?? '');
  }

  /**
   * GET /proyectos/programa/:codigo — subproyectos de un programa (pestaña
   * Subproyectos del panel).
   */
  @RequiereModulo('subproyectos')
  @Get('programa/:codigo')
  async listarPorPrograma(@Param('codigo') codigo: string) {
    return this.proyectosService.listarPorPrograma(codigo);
  }

  /**
   * POST /proyectos/programa/:codigo — crea un subproyecto del programa
   * (nombre, sede, fecha inicio/fin) con su código. Lo usan el panel
   * (`subproyectos`) y la pantalla de Cadenas, que crea el proyecto interno
   * donde cuelgan sus fichas aunque el programa no trabaje con subproyectos
   * (`campo`).
   */
  @RequiereModulo('subproyectos', 'campo')
  @Post('programa/:codigo')
  @HttpCode(HttpStatus.CREATED)
  async crearParaPrograma(
    @Param('codigo') codigo: string,
    @Body() dto: CrearProyectoProgramaDto,
    @Request() req: any,
  ) {
    const usuarioId = req?.user?.sub ?? null;
    return this.proyectosService.crearParaPrograma(codigo, dto, usuarioId);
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
  @RequiereModulo('cronograma', 'personal')
  @Get(':id/personal/disponible')
  async obtenerPersonalElegible(@Param('id', ParseUUIDPipe) id: string) {
    const data = await this.proyectosService.obtenerPersonalElegible(id);
    return { data };
  }

  /**
   * GET /proyectos/:id/personal
   * HU-14: Listar trabajadores actualmente asignados al proyecto.
   */
  @RequiereModulo('cronograma', 'personal')
  @Get(':id/personal')
  async obtenerPersonalAsignado(@Param('id', ParseUUIDPipe) id: string) {
    return this.proyectosService.obtenerPersonalAsignado(id);
  }

  /**
   * PATCH /proyectos/:id/sede
   * Cambia la sede minera asociada al proyecto (catálogo activo).
   */
  @RequiereModulo('cronograma')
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

  /**
   * POST /proyectos/:id/basico/preview — HU-12: previsualiza una edición
   * básica sin guardar. Devuelve los campos que cambiarían y las advertencias
   * (recursos con posible conflicto y días registrados fuera del nuevo rango).
   */
  @RequiereModulo('subproyectos')
  @Post(':id/basico/preview')
  @HttpCode(HttpStatus.OK)
  async previewEdicionBasica(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActualizarProyectoBasicoDto,
  ) {
    return this.proyectosService.previewEdicionBasica(id, dto);
  }

  /**
   * PATCH /proyectos/:id/basico — edita nombre, cliente, sede, fechas y tipo
   * de servicio de un proyecto (edición básica, HU-12).
   */
  @RequiereModulo('subproyectos')
  @Patch(':id/basico')
  @HttpCode(HttpStatus.OK)
  async actualizarBasico(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActualizarProyectoBasicoDto,
    @Request() req: any,
  ) {
    const usuarioId = req?.user?.sub ?? null;
    return this.proyectosService.actualizarBasico(id, dto, usuarioId);
  }

  /**
   * DELETE /proyectos/:id — elimina (soft-delete) un proyecto: no borra
   * fichas/personal/equipos asociados, solo lo saca de los listados activos.
   */
  @RequiereModulo('subproyectos')
  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  async eliminar(@Param('id', ParseUUIDPipe) id: string, @Request() req: any) {
    const usuarioId = req?.user?.sub ?? null;
    return this.proyectosService.eliminarProyecto(id, usuarioId);
  }

  @RequiereModulo('cronograma')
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
  @RequiereModulo('cronograma')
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
  @RequiereModulo('cronograma', 'personal', 'emergencias')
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
   * POST /proyectos/:id/cerrar — HU-12 + Req #15.
   * Cierra el proyecto (completado) y registra el puntaje de liderazgo (0-5).
   */
  @RequiereModulo('cronograma')
  @Post(':id/cerrar')
  @HttpCode(HttpStatus.OK)
  async cerrarProyecto(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CerrarProyectoDto,
    @Request() req: any,
  ) {
    const usuarioId = req?.user?.sub ?? null;
    return this.proyectosService.cerrarProyecto(
      id,
      dto.puntaje,
      dto.comentario ?? null,
      usuarioId,
    );
  }

  /**
   * POST /proyectos/:id/puntaje-lider — Requerimiento #15.
   * Registra el puntaje (0-5) si el proyecto ya está cerrado sin evaluación previa.
   */
  @RequiereModulo('cronograma')
  @Post(':id/puntaje-lider')
  @HttpCode(HttpStatus.OK)
  async registrarPuntajeLider(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RegistrarPuntajeLiderDto,
    @Request() req: any,
  ) {
    const usuarioId = req?.user?.sub ?? null;
    return this.proyectosService.registrarPuntajeLider(
      id,
      dto.puntaje,
      dto.comentario ?? null,
      usuarioId,
    );
  }

  // ─── HU-49 ────────────────────────────────────────────────────────────────

  /**
   * PATCH /proyectos/:id/estado
   * Cambia manualmente el estado del proyecto con motivo obligatorio.
   */
  @RequiereModulo('cronograma')
  @Patch(':id/estado')
  @HttpCode(HttpStatus.OK)
  async cambiarEstado(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangeEstadoProyectoDto,
    @Request() req: any,
  ) {
    const usuarioId = req?.user?.sub ?? null;
    return this.proyectosService.cambiarEstadoProyecto(id, dto, usuarioId);
  }

  /**
   * GET /proyectos/:id/historial
   * Lista el historial cronológico de cambios del proyecto (HU-49).
   */
  @RequiereModulo('cronograma')
  @Get(':id/historial')
  async getHistorial(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('tipoCambio') tipoCambio?: string,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
  ) {
    return this.proyectosService.getHistorial(id, {
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
      tipoCambio,
      desde,
      hasta,
    });
  }
}