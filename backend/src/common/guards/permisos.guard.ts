import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { ROLES_HIBRIDABLES, permisoVigentePorHibrido } from '../roles-hibridos';

export const PERMISOS_KEY = 'permisos';

// Decorator para marcar el permiso requerido en el controller
import { SetMetadata } from '@nestjs/common';
export const RequierePermiso = (modulo: string, accion: string) =>
  SetMetadata(PERMISOS_KEY, { modulo, accion });

@Injectable()
export class PermisosGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const permiso = this.reflector.getAllAndOverride<{
      modulo: string;
      accion: string;
    }>(PERMISOS_KEY, [context.getHandler(), context.getClass()]);

    // Si no hay decorator de permiso, solo se requiere estar autenticado
    if (!permiso) return true;

    const request = context.switchToHttp().getRequest();
    const usuario = request.user;

    if (!usuario) {
      throw new ForbiddenException('No autenticado');
    }

    // `owner` es el dueño de la plataforma: superusuario con acceso a todos los
    // módulos de todos los programas. Está fuera del catálogo RBAC, así que se
    // le concede sin depender de la lista de permisos del JWT (que en sesiones
    // previas a este cambio podría venir vacía).
    if (usuario.rolNombre === 'owner') return true;

    // Los permisos vienen en el JWT payload: usuario.permisos = ['proyectos:crear', ...]
    const permisos: string[] = usuario.permisos ?? [];
    const claveRequerida = `${permiso.modulo}:${permiso.accion}`;

    // El JWT se firma en el login y ya no cambia: si a un monitorista/gabinete
    // lo pasaron al rol complementario (modo híbrido) DESPUÉS de entrar, sus
    // permisos propios pueden haber quedado suspendidos y el token no se
    // entera. Para esos dos roles el permiso vigente siempre se resuelve
    // contra la base (ver `permisoVigentePorHibrido`); para el resto — la
    // mayoría de los requests — se sigue leyendo del JWT sin tocar la BD.
    const tienePermiso = usuario.permisosTenant
      ? permisos.includes(claveRequerida)
      : ROLES_HIBRIDABLES.includes(usuario.rolNombre)
      ? await permisoVigentePorHibrido(usuario.sub, usuario.rolNombre, permisos, permiso.modulo, permiso.accion)
      : permisos.includes(claveRequerida);

    if (!tienePermiso) {
      throw new ForbiddenException(
        `No tienes permiso para realizar esta acción (${claveRequerida})`,
      );
    }

    return true;
  }
}