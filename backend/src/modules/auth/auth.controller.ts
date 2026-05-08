import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { Public } from './decorators/public.decorator';
import { CurrentUser } from './decorators/current-user.decorator';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import type { JwtPayload } from './jwt-payload.interface';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * POST /auth/login
   * Endpoint público — no requiere JWT
   */
  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() dto: LoginDto, @Req() req: Request) {
    const ip        = req.ip ?? req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];
    return this.authService.login(dto, ip, userAgent);
  }

  /**
   * POST /auth/logout
   * Invalida la sesión en BD
   */
  @UseGuards(JwtAuthGuard)
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(@Req() req: Request) {
    const authHeader = req.headers.authorization ?? '';
    const token = authHeader.replace('Bearer ', '');
    await this.authService.logout(token);
    return { message: 'Sesión cerrada correctamente' };
  }

  /**
   * GET /auth/perfil
   * Datos del usuario autenticado
   */
  @UseGuards(JwtAuthGuard)
  @Get('perfil')
  async getPerfil(@CurrentUser() user: JwtPayload) {
    return this.authService.getPerfil(user.sub);
  }

  /**
   * GET /auth/permisos
   * Permisos agrupados por módulo — para que el frontend
   * sepa qué mostrar según el rol del usuario
   */
  @UseGuards(JwtAuthGuard)
  @Get('permisos')
  async getPermisos(@CurrentUser() user: JwtPayload) {
    return this.authService.getPermisosDelRol(user.rolId);
  }
}
