import { Body, Controller, Get, Param, Patch, Put, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { PermisosGuard } from '../../common/guards/permisos.guard';
import { ConfiguracionEspacioService } from './configuracion-espacio.service';
import { ActualizarEspacioDto } from './dto/actualizar-espacio.dto';
import { CambiarModuloDto, FijarModulosDto } from './dto/modulos-programa.dto';
import { FijarRolesModulosDto } from './dto/roles-modulos.dto';
import { FijarAgentesDto } from './dto/agentes-programa.dto';

/**
 * Configuración de espacios: módulos, visibilidad por rol, agentes, preset y
 * datos visuales de cada programa. Todo es del owner, el dueño de la
 * plataforma; ningún otro rol configura espacios.
 *
 * Fase 2 solo GUARDA la configuración. Que el menú, las rutas y el API la
 * respeten (gating) es la Fase 3.
 */
@Controller('configuracion-espacio')
@UseGuards(JwtAuthGuard, PermisosGuard, RolesGuard)
@Roles('owner')
export class ConfiguracionEspacioController {
  constructor(private readonly service: ConfiguracionEspacioService) {}

  /** GET /configuracion-espacio — programas activos con su configuración (selector de espacios). */
  @Get()
  listar() {
    return this.service.listarEspacios();
  }

  /** GET /configuracion-espacio/modulos — catálogo de módulos con sus dependencias. */
  @Get('modulos')
  catalogo() {
    return this.service.catalogoModulos();
  }

  @Get(':codigo')
  obtener(@Param('codigo') codigo: string) {
    return this.service.obtenerEspacio(codigo);
  }

  /** PATCH /configuracion-espacio/:codigo — icono, color, portada y estado. */
  @Patch(':codigo')
  actualizar(@Param('codigo') codigo: string, @Body() dto: ActualizarEspacioDto) {
    return this.service.actualizarEspacio(codigo, dto);
  }

  /** PUT /configuracion-espacio/:codigo/modulos — conjunto completo de módulos encendidos. 422 si rompe una dependencia. */
  @Put(':codigo/modulos')
  fijarModulos(@Param('codigo') codigo: string, @Body() dto: FijarModulosDto) {
    return this.service.fijarModulos(codigo, dto.activos);
  }

  /** PATCH /configuracion-espacio/:codigo/modulos/:clave — enciende o apaga uno. 422 si rompe una dependencia. */
  @Patch(':codigo/modulos/:clave')
  cambiarModulo(
    @Param('codigo') codigo: string,
    @Param('clave') clave: string,
    @Body() dto: CambiarModuloDto,
  ) {
    return this.service.cambiarModulo(codigo, clave, dto.activo);
  }

  @Get(':codigo/roles-modulos')
  rolesModulos(@Param('codigo') codigo: string) {
    return this.service.rolesModulos(codigo);
  }

  @Put(':codigo/roles-modulos')
  fijarRolesModulos(@Param('codigo') codigo: string, @Body() dto: FijarRolesModulosDto) {
    return this.service.fijarRolesModulos(codigo, dto.asignaciones);
  }

  @Get(':codigo/agentes')
  agentes(@Param('codigo') codigo: string) {
    return this.service.agentes(codigo);
  }

  @Put(':codigo/agentes')
  fijarAgentes(@Param('codigo') codigo: string, @Body() dto: FijarAgentesDto) {
    return this.service.fijarAgentes(codigo, dto.agentes);
  }
}
