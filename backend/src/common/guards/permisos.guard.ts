import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { ROLES_HIBRIDABLES, permisoVigentePorHibrido } from '../roles-hibridos';

export const PERMISOS_KEY = 'permisos';
type Permiso = { modulo: string; accion: string };
export type PermisoRequerido = Permiso & { alternativas?: Permiso[] };

// Decorator para marcar el permiso requerido en el controller
import { SetMetadata } from '@nestjs/common';
export const RequierePermiso = (modulo: string, accion: string, ...alternativas: Permiso[]) =>
  SetMetadata(PERMISOS_KEY, alternativas.length ? { modulo, accion, alternativas } : { modulo, accion });

export function permisosAceptados(requerido: PermisoRequerido): Permiso[] {
  return [requerido, ...(requerido.alternativas ?? [])];
}

@Injectable()
export class PermisosGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const permiso = this.reflector.getAllAndOverride<PermisoRequerido>(
      PERMISOS_KEY, [context.getHandler(), context.getClass()],
    );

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

    // El JWT se firma en el login y ya no cambia: si a un monitorista/gabinete
    // lo pasaron al rol complementario (modo híbrido) DESPUÉS de entrar, sus
    // permisos propios pueden haber quedado suspendidos y el token no se
    // entera. Para esos dos roles el permiso vigente siempre se resuelve
    // contra la base (ver `permisoVigentePorHibrido`); para el resto — la
    // mayoría de los requests — se sigue leyendo del JWT sin tocar la BD.
    const candidatos = permisosAceptados(permiso);
    const hibridable = !usuario.permisosTenant && ROLES_HIBRIDABLES.includes(usuario.rolNombre);
    for (const { modulo, accion } of candidatos) {
      const tienePermiso = hibridable
        ? await permisoVigentePorHibrido(usuario.sub, usuario.rolNombre, permisos, modulo, accion)
        : permisos.includes(`${modulo}:${accion}`);
      if (tienePermiso) return true;
    }
    const claves = candidatos.map(({ modulo, accion }) => `${modulo}:${accion}`).join(' o ');
    throw new ForbiddenException(`No tienes permiso para realizar esta acción (${claves})`);
  }
}
