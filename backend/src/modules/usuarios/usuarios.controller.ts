import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CambiarRolDto } from './dto/cambiar-rol.dto';
import { CreateUsuarioDto } from './dto/create-usuario.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { UpdateUsuarioDto } from './dto/update-usuario.dto';
import { UsuariosService } from './usuarios.service';

/** Gestionar usuarios (crear, cambiar rol, resetear contraseña, eliminar) es
 *  sensible: puede escalar a cualquiera a administrador. Mismo criterio que
 *  ROLES_GESTION_CATALOGOS en catalogos.controller.ts, pero más restrictivo
 *  porque acá se toca autenticación de terceros, no solo catálogos de fichas. */
const ROLES_GESTION_USUARIOS = ['owner', 'administrador'];

@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuariosService: UsuariosService) {}

  /** GET /usuarios?programa=CV — sin `programa` lista todos (compatibilidad).
   *  Sin restricción de rol adicional: cualquier sesión válida puede listar,
   *  igual que el resto de catálogos de solo lectura. */
  @Get()
  listar(@Query('programa') programa?: string) {
    return this.usuariosService.listar(programa);
  }

  @Post()
  @Roles(...ROLES_GESTION_USUARIOS)
  @UseGuards(RolesGuard)
  crear(@Body() dto: CreateUsuarioDto) {
    return this.usuariosService.crear(dto);
  }

  @Patch(':id')
  @Roles(...ROLES_GESTION_USUARIOS)
  @UseGuards(RolesGuard)
  actualizar(@Param('id') id: string, @Body() dto: UpdateUsuarioDto) {
    return this.usuariosService.actualizar(id, dto);
  }

  @Patch(':id/rol')
  @Roles(...ROLES_GESTION_USUARIOS)
  @UseGuards(RolesGuard)
  cambiarRol(@Param('id') id: string, @Body() dto: CambiarRolDto) {
    return this.usuariosService.cambiarRol(id, dto);
  }

  @Patch(':id/contrasena')
  @Roles(...ROLES_GESTION_USUARIOS)
  @UseGuards(RolesGuard)
  resetearContrasena(@Param('id') id: string, @Body() dto: ResetPasswordDto) {
    return this.usuariosService.resetearContrasena(id, dto);
  }

  @Delete(':id')
  @Roles(...ROLES_GESTION_USUARIOS)
  @UseGuards(RolesGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async eliminar(@Param('id') id: string) {
    await this.usuariosService.eliminar(id);
  }
}
