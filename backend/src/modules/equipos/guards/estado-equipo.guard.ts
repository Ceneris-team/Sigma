import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';

@Injectable()
export class EstadoEquipoGuard extends JwtAuthGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Primero forzamos la autenticación JWT (sin saltar @Public)
    const autenticado = await super.canActivate(context);
    if (!autenticado) return false;

    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('Acceso denegado: no autenticado.');
    }

    const rolNombre = user.rolNombre ?? user.rol?.nombre;
    const permitidos = ['soporte_tecnico', 'administrador', 'lider_proyecto', 'monitorista'];

    if (!permitidos.includes(rolNombre)) {
      throw new ForbiddenException('Acceso denegado: no tiene permiso para modificar el estado de este equipo.');
    }

    return true;
  }
}
