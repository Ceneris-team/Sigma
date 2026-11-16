import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, UseGuards, UseInterceptors } from '@nestjs/common';
import { OwnerPlataformaInterceptor } from '../../common/owner-plataforma.interceptor';
import { ProgramasService } from './programas.service';
import { UpdateProgramaDto } from './dto/update-programa.dto';
import { CrearDemoDto } from './dto/crear-demo.dto';
import { CrearProgramaDto } from './dto/crear-programa.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PermisosGuard } from '../../common/guards/permisos.guard';
import { ROLES_ADMINISTRAN_PROGRAMA } from '../../common/acceso-programa';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/jwt-payload.interface';

/**
 * Borrar un programa es la operación más destructiva de la plataforma: arrastra
 * por ON DELETE CASCADE sus proyectos, fichas, equipos, catálogos y usuarios.
 * Se reserva al `owner`, el dueño de la plataforma.
 */
const ROLES_BORRAR_PROGRAMA = ['owner'];

/** Crear un programa real también es solo del owner. */
const ROL_OWNER_PROGRAMAS = 'owner';

@Controller('programas')
@UseInterceptors(OwnerPlataformaInterceptor) // HT-21: el owner ve y administra todos los espacios
export class ProgramasController {
  constructor(private readonly programasService: ProgramasService) {}

  /**
   * GET /programas — todos los programas activos (reales y
   * los entornos demo), para el selector de espacios.
   */
  @Get()
  async listar() {
    return this.programasService.listar();
  }

  /**
   * POST /programas — crea un programa REAL con el preset,
   * los módulos y los agentes elegidos. Solo el owner. 422 si la elección de
   * módulos rompe una dependencia o pide un agente que el preset no tiene.
   */
  @Post()
  @Roles(ROL_OWNER_PROGRAMAS)
  @UseGuards(PermisosGuard, RolesGuard)
  @HttpCode(HttpStatus.CREATED)
  async crear(@Body() dto: CrearProgramaDto) {
    return this.programasService.crearPrograma(dto);
  }

  /**
   * POST /programas/demo — crea un entorno de prueba aislado que replica la
   * estructura (módulos, formularios, catálogos) de SM o CV sin sus datos.
   * Solo el owner: un demo nace con módulos y agentes sembrados, y su color
   * se fija después con PATCH /configuracion-espacio, que ya era del owner.
   */
  @Post('demo')
  @Roles(ROL_OWNER_PROGRAMAS)
  @UseGuards(PermisosGuard, RolesGuard)
  @HttpCode(HttpStatus.CREATED)
  async crearDemo(@Body() dto: CrearDemoDto) {
    return this.programasService.crearDemo(dto);
  }

  /**
   * GET /programas/:codigo — datos generales del programa
   */
  @Get(':codigo')
  async obtenerPorCodigo(@Param('codigo') codigo: string) {
    return this.programasService.obtenerPorCodigo(codigo);
  }

  /**
   * PATCH /programas/:codigo — edita el nombre del programa. El owner, o un
   * administrador de ese mismo programa (ver common/acceso-programa).
   * El código no cambia: un `codigo` distinto del actual responde 422.
   */
  @Patch(':codigo')
  @Roles(...ROLES_ADMINISTRAN_PROGRAMA)
  @UseGuards(PermisosGuard, RolesGuard)
  async actualizar(
    @Param('codigo') codigo: string,
    @Body() dto: UpdateProgramaDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.programasService.actualizar(codigo, dto, user);
  }

  /**
   * DELETE /programas/:codigo — elimina un entorno demo con toda su isla de
   * datos. Solo el `owner`; San Martín, Cerro Verde y cualquier otro programa
   * permanente responden 403 aunque quien llame sea el owner.
   *
   * El rol se comprueba dos veces a propósito: aquí con el guard, y otra vez
   * dentro del servicio. Así un futuro llamador interno que se salte el
   * controlador tampoco puede borrar un programa.
   */
  @Delete(':codigo')
  @Roles(...ROLES_BORRAR_PROGRAMA)
  @UseGuards(RolesGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async eliminarDemo(
    @Param('codigo') codigo: string,
    @CurrentUser() user: JwtPayload,
  ) {
    await this.programasService.eliminarDemo(codigo, user?.rolNombre ?? null);
  }
}
