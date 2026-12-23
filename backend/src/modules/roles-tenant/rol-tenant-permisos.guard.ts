import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PATH_METADATA } from '@nestjs/common/constants';
import { PERMISOS_KEY, permisosAceptados, type PermisoRequerido } from '../../common/guards/permisos.guard';
import type { JwtPayload } from '../auth/jwt-payload.interface';

/** Un perfil reducido nunca hereda una operación que solo compruebe el nombre funcional. */
@Injectable()
export class RolTenantPermisosGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(ctx: ExecutionContext): boolean {
    const { user } = ctx.switchToHttp().getRequest<{ user?: JwtPayload }>();
    if (!user?.permisosTenant || user.rolNombre === 'owner') return true;
    const requerido = this.reflector.getAllAndOverride<PermisoRequerido>(
      PERMISOS_KEY, [ctx.getHandler(), ctx.getClass()],
    );
    if (requerido) {
      if (permisosAceptados(requerido).some(({ modulo, accion }) =>
        user.permisos.includes(`${modulo}:${accion}`)))
        return true;
      throw new ForbiddenException(
        'El rol de tu organización no permite esta operación.',
      );
    }
    const controlador = this.reflector.get<string>(
      PATH_METADATA,
      ctx.getClass(),
    );
    const ruta = this.reflector.get<string>(PATH_METADATA, ctx.getHandler());
    // Identidad, navegación y preferencias propias; el servicio valida membresía y usuario.
    if (
      controlador === 'auth' ||
      (controlador === 'notificaciones-organizacion' &&
        ['mis-preferencias', 'mis-preferencias/:evento'].includes(ruta)) ||
      (controlador === 'configuracion-espacio' &&
        [':codigo/navegacion', ':codigo/marca'].includes(ruta))
    )
      return true;
    throw new ForbiddenException({
      statusCode: 403,
      message:
        'Esta operación no tiene un permiso delegable para roles propios.',
      permisoNoDelegable: true,
    });
  }
}
