import {
  Body,
  BadRequestException,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '../upload/multipart-seguro';
import type { Response } from 'express';
import { LIMITE_EXCEL_CATALOGO } from '../catalogos/libro-catalogos';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CambiarRolDto } from './dto/cambiar-rol.dto';
import { CreateUsuarioDto } from './dto/create-usuario.dto';
import { EmitirInvitacionDto } from './dto/emitir-invitacion.dto';
import { InvitacionesService } from './invitaciones.service';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { UpdateUsuarioDto } from './dto/update-usuario.dto';
import { UsuariosService } from './usuarios.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { ROLES_ADMINISTRAN_PROGRAMA } from '../../common/acceso-programa';

/** Gestionar usuarios (crear, cambiar rol, resetear contraseña, eliminar) es
 *  sensible: puede escalar a cualquiera a administrador. Mismo criterio que
 *  ROLES_GESTION_CATALOGOS en catalogos.controller.ts, pero más restrictivo
 *  porque acá se toca autenticación de terceros, no solo catálogos de fichas. */
// A qué programa puede tocar cada uno lo decide el servicio (common/acceso-programa):
// el owner, todos; un administrador, solo el de su sesión.
const ROLES_GESTION_USUARIOS = ROLES_ADMINISTRAN_PROGRAMA;

@Controller('usuarios')
export class UsuariosController {
  constructor(
    private readonly usuariosService: UsuariosService,
    private readonly invitacionesService: InvitacionesService,
  ) {}

  @Get('personal-maestro/exportar')
  @Roles(...ROLES_GESTION_USUARIOS)
  @UseGuards(RolesGuard)
  async exportarMaestros(@CurrentUser() user: JwtPayload, @Res() res: Response) {
    const archivo = await this.usuariosService.exportarMaestros(user);
    res.setHeader('Cache-Control', 'private, no-store');
    res.attachment('monitoristas-y-supervisores.xlsx').send(archivo);
  }

  @Post('personal-maestro/importar')
  @Roles(...ROLES_GESTION_USUARIOS)
  @UseGuards(RolesGuard)
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: LIMITE_EXCEL_CATALOGO, files: 1 } }))
  importarMaestros(@UploadedFile() archivo: Express.Multer.File | undefined, @CurrentUser() user: JwtPayload) {
    if (!archivo) throw new BadRequestException('Selecciona el archivo Excel.');
    return this.usuariosService.importarMaestros(archivo.buffer, user);
  }

  @Post('invitaciones')
  @Roles(...ROLES_GESTION_USUARIOS)
  @UseGuards(RolesGuard)
  invitar(@Body() dto: EmitirInvitacionDto, @CurrentUser() user: JwtPayload) {
    return this.invitacionesService.emitir(dto, user);
  }

  @Get('invitaciones')
  @Roles(...ROLES_GESTION_USUARIOS)
  @UseGuards(RolesGuard)
  listarInvitaciones(
    @Query('programa') programa: string | undefined,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.invitacionesService.listar(programa, user);
  }

  @Post('invitaciones/:id/reenviar')
  @Roles(...ROLES_GESTION_USUARIOS)
  @UseGuards(RolesGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  reenviarInvitacion(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('programa') programa: string | undefined,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.invitacionesService.reenviar(id, programa, user);
  }

  @Delete('invitaciones/:id')
  @Roles(...ROLES_GESTION_USUARIOS)
  @UseGuards(RolesGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  revocarInvitacion(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('programa') programa: string | undefined,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.invitacionesService.revocar(id, programa, user);
  }

  /** GET /usuarios?programa=<código> — owner y administradores. Expone emails y
   *  roles, así que ya no lo lista cualquier sesión: el owner ve el programa
   *  que pida (o todos, sin `programa`); un administrador, solo el suyo. */
  @Get()
  @Roles(...ROLES_GESTION_USUARIOS)
  @UseGuards(RolesGuard)
  listar(@Query('programa') programa: string | undefined, @CurrentUser() user: JwtPayload) {
    return this.usuariosService.listar(programa, user);
  }

  @Post()
  @Roles(...ROLES_GESTION_USUARIOS)
  @UseGuards(RolesGuard)
  crear(@Body() dto: CreateUsuarioDto, @CurrentUser() user: JwtPayload) {
    return this.usuariosService.crear(dto, user);
  }

  @Patch(':id')
  @Roles(...ROLES_GESTION_USUARIOS)
  @UseGuards(RolesGuard)
  actualizar(@Param('id') id: string, @Body() dto: UpdateUsuarioDto, @CurrentUser() user: JwtPayload) {
    return this.usuariosService.actualizar(id, dto, user);
  }

  @Patch(':id/rol')
  @Roles(...ROLES_GESTION_USUARIOS)
  @UseGuards(RolesGuard)
  cambiarRol(@Param('id') id: string, @Body() dto: CambiarRolDto, @CurrentUser() user: JwtPayload) {
    return this.usuariosService.cambiarRol(id, dto, user);
  }

  @Patch(':id/contrasena')
  @Roles(...ROLES_GESTION_USUARIOS)
  @UseGuards(RolesGuard)
  resetearContrasena(@Param('id') id: string, @Body() dto: ResetPasswordDto, @CurrentUser() user: JwtPayload) {
    return this.usuariosService.resetearContrasena(id, dto, user);
  }

  @Delete(':id')
  @Roles(...ROLES_GESTION_USUARIOS)
  @UseGuards(RolesGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async eliminar(@Param('id') id: string, @CurrentUser() user: JwtPayload) {
    await this.usuariosService.eliminar(id, user);
  }
}
