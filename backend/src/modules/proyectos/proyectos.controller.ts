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
import {
  PermisosGuard,
  RequierePermiso,
} from '../../common/guards/permisos.guard';

// TODO: descomentar cuando el módulo de auth esté listo
// import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
// import { UseGuards } from '@nestjs/common';

@Controller('proyectos')
// @UseGuards(JwtAuthGuard, PermisosGuard)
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
}