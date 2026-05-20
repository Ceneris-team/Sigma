import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';

@Injectable()
export class SoporteTecnicoGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('Acceso denegado: no autenticado.');
    }

    const rolNombre = user.rolNombre ?? user.rol?.nombre;

    if (rolNombre !== 'soporte_tecnico') {
      throw new ForbiddenException('Acceso denegado: solo Soporte Técnico puede realizar esta acción.');
    }

    return true;
  }
}
