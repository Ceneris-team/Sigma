import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { Request } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../../../db/client';
import { usuarios } from '../../../db/schema';
import type { JwtPayload } from '../jwt-payload.interface';
import { permisosCaducados } from '../permisos-version';
import { rolVigente } from '../alias-roles';
import { TOKEN_COOKIE } from '../auth.controller';

// Cookie HttpOnly primero (caso normal del frontend),
// header Authorization Bearer como fallback (curl/postman/tests).
function fromCookieOrHeader(req: Request): string | null {
  const fromCookie = (req as Request & { cookies?: Record<string, string> }).cookies?.[TOKEN_COOKIE];
  if (fromCookie) return fromCookie;
  return ExtractJwt.fromAuthHeaderAsBearerToken()(req);
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService) {
    super({
      jwtFromRequest: fromCookieOrHeader,
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET')!,
    });
  }

  async validate(payload: JwtPayload): Promise<JwtPayload> {
    const usuario = await db
      .select({
        id:              usuarios.id,
        activo:          usuarios.activo,
        permisosVersion: usuarios.permisosVersion,
      })
      .from(usuarios)
      .where(eq(usuarios.id, payload.sub))
      .limit(1);

    if (!usuario[0]) {
      throw new UnauthorizedException('Usuario no encontrado');
    }
    if (!usuario[0].activo) {
      throw new UnauthorizedException('Cuenta desactivada');
    }
    // El bloqueo por intentos fallidos (HU-15) NO se mira aquí: frena nuevos
    // inicios de sesión, no las sesiones ya abiertas. Si las cortara, bastaría
    // fallar 5 veces con el correo de alguien para sacarlo de su sesión.

    // Permisos caducados (Fase 1, tarea 5). La consulta de arriba ya se hacía
    // para comprobar que la cuenta sigue activa, así que comparar la versión no
    // cuesta un viaje más. La regla, con sus casos límite, está en
    // `permisos-version.ts` para poder probarla sin base de datos.
    if (permisosCaducados(payload.permisosVersion, usuario[0].permisosVersion)) {
      throw new UnauthorizedException(
        'Tus permisos cambiaron. Vuelve a iniciar sesión.',
      );
    }

    // Un rol renombrado (roles.alias, 0101) sigue valiendo en los JWT viejos.
    const rolNombre = await rolVigente(payload.rolNombre);
    return rolNombre === payload.rolNombre ? payload : { ...payload, rolNombre };
  }
}
