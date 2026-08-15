import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { eq, and } from 'drizzle-orm';
import { PERMISOS_KEY } from '../decorators/permisos.decorator';
import { db } from '../../../db/client';
import { rolesPermisos, permisos } from '../../../db/schema';
import { tienePermisoPorHibrido } from '../../../common/roles-hibridos';
import type { JwtPayload } from '../jwt-payload.interface';

@Injectable()
export class PermisosGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const permisoRequerido = this.reflector.getAllAndOverride<{
      modulo: string;
      accion: string;
    }>(PERMISOS_KEY, [context.getHandler(), context.getClass()]);

    if (!permisoRequerido) return true;

    const { user } = context
      .switchToHttp()
      .getRequest<{ user: JwtPayload }>();

    // `owner` es el dueño de la plataforma: superusuario que ve todos los
    // módulos de todos los programas (San Martín, Cerro Verde…). Está fuera del
    // catálogo RBAC (no tiene filas en `roles_permisos`), así que la comprobación
    // por tabla siempre fallaría; se le concede acceso aquí.
    if (user.rolNombre === 'owner') return true;

    const resultado = await db
      .select({ id: permisos.id })
      .from(rolesPermisos)
      .innerJoin(permisos, eq(rolesPermisos.permisoId, permisos.id))
      .where(
        and(
          eq(rolesPermisos.rolId, user.rolId),
          eq(permisos.modulo, permisoRequerido.modulo),
          eq(permisos.accion, permisoRequerido.accion),
        ),
      )
      .limit(1);

    // Modo híbrido: los permisos del rol complementario no cuelgan de
    // `user.rolId`, se resuelven aparte (ver common/roles-hibridos.ts).
    if (
      resultado.length === 0 &&
      !(await tienePermisoPorHibrido(user.sub, permisoRequerido.modulo, permisoRequerido.accion))
    ) {
      throw new ForbiddenException(
        `Sin permiso para: ${permisoRequerido.modulo}.${permisoRequerido.accion}`,
      );
    }
    return true;
  }
}
