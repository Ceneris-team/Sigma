import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { Public, RequiereAuth } from '../auth/decorators/public.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CambiarRolDto } from './dto/cambiar-rol.dto';
import { CreateUsuarioDto } from './dto/create-usuario.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { UpdateUsuarioDto } from './dto/update-usuario.dto';
import { UsuariosService } from './usuarios.service';

@Public()
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuariosService: UsuariosService) {}

  /** GET /usuarios?programa=CV — sin `programa` lista todos (compatibilidad). */
  @Get()
  listar(@Query('programa') programa?: string) {
    return this.usuariosService.listar(programa);
  }

  /**
   * GET /usuarios/personal-vinculable?q=texto
   * Trabajadores de planilla para el selector del alta de usuario. Requiere
   * sesión aunque el resto del controller sea público: expone DNI y nombres.
   */
  @Get('personal-vinculable')
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  listarPersonalVinculable(@Query('q') q?: string) {
    return this.usuariosService.listarPersonalVinculable(q);
  }

  @Post()
  crear(@Body() dto: CreateUsuarioDto) {
    return this.usuariosService.crear(dto);
  }

  @Patch(':id')
  actualizar(@Param('id') id: string, @Body() dto: UpdateUsuarioDto) {
    return this.usuariosService.actualizar(id, dto);
  }

  @Patch(':id/rol')
  cambiarRol(@Param('id') id: string, @Body() dto: CambiarRolDto) {
    return this.usuariosService.cambiarRol(id, dto);
  }

  @Patch(':id/contrasena')
  resetearContrasena(@Param('id') id: string, @Body() dto: ResetPasswordDto) {
    return this.usuariosService.resetearContrasena(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async eliminar(@Param('id') id: string) {
    await this.usuariosService.eliminar(id);
  }
}
