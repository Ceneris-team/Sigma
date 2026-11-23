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
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ThrottlerGuard } from '@nestjs/throttler';
import { AuthService, type TokensSesion } from './auth.service';
import { LoginDto } from './dto/login.dto';
import {
  RecuperarContrasenaDto,
  RestablecerContrasenaDto,
} from './dto/recuperar-contrasena.dto';
import { REFRESH_COOKIE } from './sesiones';
import { CambiarProgramaDto } from './dto/cambiar-programa.dto';
import { GuardarFirmaDto } from './dto/guardar-firma.dto';
import { Public } from './decorators/public.decorator';
import { CurrentUser } from './decorators/current-user.decorator';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import type { JwtPayload } from './jwt-payload.interface';
import { RequiereModulo } from '../../common/guards/modulo-activo.guard';

/** JWT de acceso, corto (HU-19: JWT_ACCESS_MINUTOS, 15 por defecto). */
export const TOKEN_COOKIE = 'sigma_token';
export { REFRESH_COOKIE };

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

function cookieOptions(maxAgeMs: number) {
  return {
    httpOnly: true, // JS no puede leerla → XSS-safe
    secure: cookieSecure(), // HTTPS obligatorio salvo override
    sameSite: 'lax' as const, // protege contra CSRF en navegación normal
    maxAge: maxAgeMs,
    path: '/',
  };
}

/**
 * Pone las cookies de la sesión (HU-19). La de acceso vive lo que el JWT; la
 * del refresh, hasta que vence la sesión. El refresh va con `path: '/'` y no
 * restringido a /auth/refresh porque el proxy de Next también lo necesita para
 * renovar el acceso al navegar entre páginas (frontend/proxy.ts).
 */
function ponerCookiesSesion(res: Response, tokens: TokensSesion) {
  res.cookie(
    TOKEN_COOKIE,
    tokens.accessToken,
    cookieOptions(tokens.expiresIn * 1000),
  );
  if (tokens.refreshToken && tokens.refreshExpiraEn) {
    const ms = Math.max(0, tokens.refreshExpiraEn.getTime() - Date.now());
    res.cookie(REFRESH_COOKIE, tokens.refreshToken, cookieOptions(ms));
  }
}

function limpiarCookiesSesion(res: Response) {
  res.clearCookie(TOKEN_COOKIE, { path: '/' });
  res.clearCookie(REFRESH_COOKIE, { path: '/' });
}

function leerCookie(req: Request, nombre: string): string | null {
  // `req.cookies` es `any` en los tipos de Express: se fija aquí su forma real.
  const cookies = (req as unknown as { cookies?: Record<string, string> })
    .cookies;
  return cookies?.[nombre] || null;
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

    ponerCookiesSesion(res, result);

    // No exponemos el accessToken ni el refresh al cliente. `expiresIn` (en
    // segundos) es lo que usa el frontend para refrescar antes de que caduque.
    return {
      tokenType: result.tokenType,
      expiresIn: result.expiresIn,
      usuario:   result.usuario,
    };
  }

  /**
   * POST /auth/refresh (HU-19, SIG-227)
   *
   * Cambia el refresh token de la cookie por uno nuevo y emite otro JWT de
   * acceso. Es público porque se llama justo cuando el acceso ya caducó; su
   * credencial es la propia cookie `sigma_refresh`. Ver sesiones.ts.
   */
  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const refreshToken = leerCookie(req, REFRESH_COOKIE);
    if (!refreshToken) {
      throw new UnauthorizedException(
        'No hay una sesión que renovar. Inicia sesión.',
      );
    }
    try {
      const tokens = await this.authService.refresh(refreshToken);
      ponerCookiesSesion(res, tokens);
      return { tokenType: 'Bearer', expiresIn: tokens.expiresIn };
    } catch (err) {
      limpiarCookiesSesion(res);
      throw err;
    }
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
    const result = await this.authService.cambiarPrograma(
      user.sub,
      dto.codigo,
      user.sid,
    );

    ponerCookiesSesion(res, result);

    // Mismo criterio que en login: el token vive solo en la cookie.
    return {
      tokenType: result.tokenType,
      expiresIn: result.expiresIn,
      rol: result.rol,
      programa: result.programa,
    };
  }

  /**
   * POST /auth/logout — cierra la sesión de ESTE dispositivo y limpia las cookies.
   *
   * Público (HU-19) para que funcione aunque el acceso ya haya caducado: con
   * el guard, un logout a los 16 minutos respondía 401 y la sesión del
   * servidor quedaba abierta. Solo puede cerrar la sesión cuyo token presenta.
   */
  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.authService.logout(
      leerCookie(req, REFRESH_COOKIE),
      extractToken(req),
    );
    limpiarCookiesSesion(res);
    return { message: 'Sesión cerrada correctamente' };
  }

  /**
   * GET /auth/sesiones — sesiones abiertas del usuario en todos sus
   * dispositivos, con la actual marcada (HU-19, SIG-228).
   */
  @UseGuards(JwtAuthGuard)
  @Get('sesiones')
  async listarSesiones(@CurrentUser() user: JwtPayload) {
    return this.authService.listarSesiones(user.sub, user.sid);
  }

  /**
   * POST /auth/sesiones/cerrar-todas — cierra la sesión en todos los
   * dispositivos, este incluido (HU-19, SIG-228). Los JWT de acceso de las
   * demás sesiones dejan de valer en su siguiente petición.
   */
  @UseGuards(JwtAuthGuard)
  @Post('sesiones/cerrar-todas')
  @HttpCode(HttpStatus.OK)
  async cerrarTodas(
    @CurrentUser() user: JwtPayload,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { cerradas } = await this.authService.cerrarTodasLasSesiones(
      user.sub,
    );
    limpiarCookiesSesion(res);
    return {
      cerradas,
      message: 'Se cerró la sesión en todos los dispositivos.',
    };
  }

  /**
   * POST /auth/recuperar-contrasena — envía el enlace para restablecer la
   * contraseña (HU-19, SIG-228). Responde lo mismo exista o no el correo.
   * Mismo límite por IP que el login.
   */
  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('recuperar-contrasena')
  @HttpCode(HttpStatus.OK)
  async recuperarContrasena(@Body() dto: RecuperarContrasenaDto) {
    return this.authService.solicitarRecuperacion(dto.email);
  }

  /**
   * POST /auth/restablecer-contrasena — fija la contraseña nueva con el token
   * del enlace y cierra todas las sesiones (HU-19, SIG-228).
   */
  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('restablecer-contrasena')
  @HttpCode(HttpStatus.OK)
  async restablecerContrasena(
    @Body() dto: RestablecerContrasenaDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.restablecerContrasena(
      dto.token,
      dto.password,
    );
    // Si este navegador tenía una sesión abierta, ya no vale.
    limpiarCookiesSesion(res);
    return result;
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
      this.authService.getPerfil(user.sub, user),
      this.authService.getPermisosDelRol(user.rolId, user.rolNombre, user.permisosTenant ? user.permisos : undefined),
    ]);
    return { usuario: perfil, permisos };
  }

  /**
   * GET /auth/perfil
   */
  @UseGuards(JwtAuthGuard)
  @Get('perfil')
  async getPerfil(@CurrentUser() user: JwtPayload) {
    return this.authService.getPerfil(user.sub, user);
  }

  /**
   * GET /auth/permisos
   */
  @UseGuards(JwtAuthGuard)
  @Get('permisos')
  async getPermisos(@CurrentUser() user: JwtPayload) {
    return this.authService.getPermisosDelRol(user.rolId, user.rolNombre, user.permisosTenant ? user.permisos : undefined);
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
