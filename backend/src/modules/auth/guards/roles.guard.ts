import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { JwtPayload } from '../jwt-payload.interface';

/**
 * Guard de roles: verifica que el usuario tenga el rol requerido.
 * Se usa junto con @Roles('administrador', 'lider_proyecto')
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const rolesRequeridos = this.reflector.getAllAndOverride<string[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    // Si no hay @Roles() definido, el endpoint solo requiere JWT válido
    if (!rolesRequeridos || rolesRequeridos.length === 0) return true;

    const { user } = context.switchToHttp().getRequest<{ user: JwtPayload }>();

    if (!rolesRequeridos.includes(user.rolNombre)) {
      throw new ForbiddenException(
        `Acceso denegado. Se requiere uno de estos roles: ${rolesRequeridos.join(', ')}`,
      );
    }
    return true;
  }
}
