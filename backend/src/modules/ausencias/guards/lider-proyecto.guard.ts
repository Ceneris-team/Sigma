import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import type { JwtPayload } from '../../auth/jwt-payload.interface';

/** Roles que pueden registrar ausencias (HU-44 planificadas y HU-45 urgentes). */
const ROLES_REGISTRO_AUSENCIAS = ['lider_proyecto', 'administrador'] as const;

/**
 * Permite registrar ausencias si el usuario es Líder, Administrador,
 * o tiene permiso granular ausencias:registrar / ausencias:aprobar en el JWT.
 */
@Injectable()
export class LiderProyectoGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{ user?: JwtPayload }>();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('Acceso denegado: no autenticado.');
    }

    const rolNombre = user.rolNombre ?? (user as { rol?: { nombre?: string } }).rol?.nombre;

    if (rolNombre && ROLES_REGISTRO_AUSENCIAS.includes(rolNombre as (typeof ROLES_REGISTRO_AUSENCIAS)[number])) {
      return true;
    }

    const permisos = user.permisos ?? [];
    const tienePermisoAusencias =
      permisos.includes('ausencias:registrar') || permisos.includes('ausencias:aprobar');

    if (tienePermisoAusencias) {
      return true;
    }

    throw new ForbiddenException(
      'Acceso denegado: se requiere rol Líder de Proyecto, Administrador o permiso de ausencias.',
    );
  }
}
