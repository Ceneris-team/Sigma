import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ThrottlerGuard } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { CambiarProgramaDto } from './dto/cambiar-programa.dto';
import { GuardarFirmaDto } from './dto/guardar-firma.dto';
import { Public } from './decorators/public.decorator';
import { CurrentUser } from './decorators/current-user.decorator';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import type { JwtPayload } from './jwt-payload.interface';
import { RequiereModulo } from '../../common/guards/modulo-activo.guard';

export const TOKEN_COOKIE = 'sigma_token';
const EIGHT_HOURS_MS = 8 * 60 * 60 * 1000;

/**
 * `Secure` obliga a HTTPS: el navegador descarta la cookie si la página se
 * sirvió por http:// (p. ej. entrando por la IP del servidor). COOKIE_SECURE
 * permite forzarlo en cualquier sentido; si no está definida, se mantiene el
 * comportamiento de siempre (activo solo en producción).
 *
 * Ojo: COOKIE_SECURE=false deja el JWT de sesión viajando en texto plano.
 * Usarlo solo mientras el acceso por HTTP sea necesario.
 */
function cookieSecure(): boolean {
  const flag = process.env.COOKIE_SECURE?.trim().toLowerCase();
  if (flag === 'true')  return true;
  if (flag === 'false') return false;
  return process.env.NODE_ENV === 'production';
}

function cookieOptions() {
  return {
    httpOnly: true,                    // JS no puede leerla → XSS-safe
    secure:   cookieSecure(),          // HTTPS obligatorio salvo override
    sameSite: 'lax' as const,          // protege contra CSRF en navegación normal
    maxAge:   EIGHT_HOURS_MS,
    path:     '/',
  };
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * POST /auth/login
   * Setea cookie HttpOnly con el JWT. Devuelve datos del usuario en el body
   * (sin el token — el token vive sólo en la cookie).
   *
   * Límite por IP (HU-15): ThrottlerGuard responde 429 al pasar de
   * LOGIN_LIMITE_IP intentos en LOGIN_VENTANA_SEG (ver limite-login.ts).
   */
  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const ip        = req.ip ?? req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];
    const result    = await this.authService.login(dto, ip, userAgent);

    res.cookie(TOKEN_COOKIE, result.accessToken, cookieOptions());

    // No exponemos el accessToken al cliente
    return {
      tokenType: result.tokenType,
      expiresIn: result.expiresIn,
      usuario:   result.usuario,
    };
  }

  /**
   * POST /auth/cambiar-programa
   *
   * Entra a un espacio y reemite la cookie con el rol y los permisos DE ESE
   * espacio (Fase 1, tarea 5). La cabecera `X-Programa` cambia qué datos se
   * ven; esto cambia además con qué permisos, que es lo que hacía falta para
   * que alguien pueda ser gabinetista en un programa y líder en otro.
   *
   * El owner puede entrar a cualquiera; los demás, solo donde tengan membresía.
   */
  @UseGuards(JwtAuthGuard)
  @Post('cambiar-programa')
  @HttpCode(HttpStatus.OK)
  async cambiarPrograma(
    @CurrentUser() user: JwtPayload,
    @Body() dto: CambiarProgramaDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.cambiarPrograma(user.sub, dto.codigo);

    res.cookie(TOKEN_COOKIE, result.accessToken, cookieOptions());

    // Mismo criterio que en login: el token vive solo en la cookie.
    return {
      tokenType: result.tokenType,
      rol: result.rol,
      programa: result.programa,
    };
  }

  /**
   * POST /auth/logout — invalida sesión en BD y limpia cookie
   */
  @UseGuards(JwtAuthGuard)
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = extractToken(req);
    if (token) await this.authService.logout(token);
    res.clearCookie(TOKEN_COOKIE, { path: '/' });
    return { message: 'Sesión cerrada correctamente' };
  }

  /**
   * GET /auth/me
   * Verifica la cookie y devuelve datos + permisos.
   * Bootstrap único del frontend después del login.
   */
  @UseGuards(JwtAuthGuard)
  @Get('me')
  async getMe(@CurrentUser() user: JwtPayload) {
    const [perfil, permisos] = await Promise.all([
      this.authService.getPerfil(user.sub),
      this.authService.getPermisosDelRol(user.rolId, user.rolNombre),
    ]);
    return { usuario: perfil, permisos };
  }

  /**
   * GET /auth/perfil
   */
  @UseGuards(JwtAuthGuard)
  @Get('perfil')
  async getPerfil(@CurrentUser() user: JwtPayload) {
    return this.authService.getPerfil(user.sub);
  }

  /**
   * GET /auth/permisos
   */
  @UseGuards(JwtAuthGuard)
  @Get('permisos')
  async getPermisos(@CurrentUser() user: JwtPayload) {
    return this.authService.getPermisosDelRol(user.rolId, user.rolNombre);
  }

  /**
   * POST /auth/me/firma
   * Registra (o reemplaza) la firma propia del usuario, usada para estampar el
   * PDF de Cerro Verde exportado. Solo el administrador de contrato — ver
   * `AuthService.ROLES_CON_FIRMA_PROPIA`.
   */
  @UseGuards(JwtAuthGuard)
  @RequiereModulo('mi_firma', 'campo')
  @Post('me/firma')
  @HttpCode(HttpStatus.OK)
  async guardarMiFirma(@CurrentUser() user: JwtPayload, @Body() dto: GuardarFirmaDto) {
    if (!AuthService.ROLES_CON_FIRMA_PROPIA.includes(user.rolNombre)) {
      throw new ForbiddenException('Tu rol no puede registrar una firma.');
    }
    return this.authService.guardarFirmaPropia(user.sub, dto.imagenBase64);
  }

  /**
   * DELETE /auth/me/firma
   */
  @UseGuards(JwtAuthGuard)
  @RequiereModulo('mi_firma', 'campo')
  @Delete('me/firma')
  @HttpCode(HttpStatus.OK)
  async eliminarMiFirma(@CurrentUser() user: JwtPayload) {
    if (!AuthService.ROLES_CON_FIRMA_PROPIA.includes(user.rolNombre)) {
      throw new ForbiddenException('Tu rol no puede registrar una firma.');
    }
    return this.authService.eliminarFirmaPropia(user.sub);
  }
}

// Lee el token de cookie primero, header después
function extractToken(req: Request): string | null {
  const fromCookie = (req as Request & { cookies?: Record<string, string> }).cookies?.[TOKEN_COOKIE];
  if (fromCookie) return fromCookie;
  const auth = req.headers.authorization ?? '';
  return auth.startsWith('Bearer ') ? auth.slice(7) : null;
}
