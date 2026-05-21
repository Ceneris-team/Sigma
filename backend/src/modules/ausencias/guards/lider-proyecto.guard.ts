import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';

@Injectable()
export class LiderProyectoGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('Acceso denegado: no autenticado.');
    }

    const rolNombre = user.rolNombre ?? user.rol?.nombre;

    if (rolNombre !== 'lider_proyecto') {
      throw new ForbiddenException('Acceso denegado: solo Líder de Proyecto puede realizar esta acción.');
    }

    return true;
  }
}
