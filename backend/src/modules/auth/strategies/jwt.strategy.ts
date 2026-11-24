import { resolverPerfilTenant } from '../../roles-tenant/rol-tenant-sesion';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { Request } from 'express';
import { and, eq, sql } from 'drizzle-orm';
import { db } from '../../../db/client';
import { organizaciones, sesiones, usuarios } from '../../../db/schema';
import { emitidoAntesDeRevocar } from '../sesiones';
import {
  bloqueaPorSuspension,
  mensajeOrganizacionSuspendida,
} from '../organizacion-suspendida';

/** Un `sid` que no es UUID haría fallar la consulta con un 500 en vez de un 401. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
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
    // La sesión del token (HU-19) se trae en la MISMA consulta que ya se hacía
    // para la cuenta: comprobarla no cuesta un viaje más a la base.
    const usuario = await db
      .select({
        id:              usuarios.id,
        activo:          usuarios.activo,
        permisosVersion: usuarios.permisosVersion,
        sesionesRevocadasEn: usuarios.sesionesRevocadasEn,
        sesionActiva: sesiones.activa,
        // HU-46: la organización del token, en la misma consulta.
        organizacionNombre: organizaciones.nombre,
        organizacionSuspendidaEn: organizaciones.suspendidaEn,
      })
      .from(usuarios)
      .leftJoin(
        organizaciones,
        payload.programaId && UUID.test(payload.programaId)
          ? eq(organizaciones.id, payload.programaId)
          : sql`false`,
      )
      .leftJoin(
        sesiones,
        and(
          eq(sesiones.usuarioId, usuarios.id),
          payload.sid && UUID.test(payload.sid)
            ? eq(sesiones.id, payload.sid)
            : sql`false`,
        ),
      )
      .where(eq(usuarios.id, payload.sub))
      .limit(1);

    if (!usuario[0]) {
      throw new UnauthorizedException('Usuario no encontrado');
    }
    if (!usuario[0].activo) {
      throw new UnauthorizedException('Cuenta desactivada');
    }

    // Sesión cerrada (logout, "cerrar en todos los dispositivos", contraseña
    // restablecida o refresh reutilizado): el acceso deja de valer al momento,
    // sin esperar a que caduque.
    if (payload.sid && usuario[0].sesionActiva !== true) {
      throw new UnauthorizedException(
        'La sesión fue cerrada. Vuelve a iniciar sesión.',
      );
    }
    // Tokens sin `sid` (emitidos antes de HU-19, de 8 h) y cualquiera anterior
    // a un "cerrar todas" o a un restablecimiento de contraseña.
    if (emitidoAntesDeRevocar(payload.iat, usuario[0].sesionesRevocadasEn)) {
      throw new UnauthorizedException(
        'La sesión fue cerrada. Vuelve a iniciar sesión.',
      );
    }
    // Organización suspendida por el owner (HU-46): corta al momento todas
    // sus sesiones; el owner sigue entrando para administrarla.
    if (
      bloqueaPorSuspension(
        payload.rolNombre,
        usuario[0].organizacionSuspendidaEn,
      )
    ) {
      throw new UnauthorizedException(
        mensajeOrganizacionSuspendida(usuario[0].organizacionNombre),
      );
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
    return resolverPerfilTenant(db, rolNombre === payload.rolNombre ? payload : { ...payload, rolNombre });
  }
}
