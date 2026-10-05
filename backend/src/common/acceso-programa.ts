/**
 * Quién administra un programa (configuración del espacio y sus usuarios).
 *
 * - El `owner` administra todos: es el dueño de la plataforma y el único que
 *   ve el selector, crea o borra programas, y fija preset, código, icono y
 *   color.
 * - Un `administrador` administra SOLO el programa de su sesión: el rol del
 *   JWT es el de su programa activo (`usuario_programa_rol`, Fase 1), así que
 *   ser administradora de un programa da la configuración de ese programa y
 *   de ningún otro. Para delegarle un programa a alguien basta con darle ese rol
 *   en ese programa.
 *
 * Esta es la única definición de la regla: la usan configuracion-espacio,
 * programas y usuarios. Un guard de rol (`@Roles('owner', 'administrador')`)
 * solo dice QUIÉN puede intentar; esto dice SOBRE QUÉ programa.
 */
import { ForbiddenException } from '@nestjs/common';
import type { JwtPayload } from '../modules/auth/jwt-payload.interface';
import { ROL_ADMINISTRADOR, ROL_OWNER } from '../db/rbac-catalogo';

export { ROL_OWNER };
export const ROL_ADMINISTRADOR_PROGRAMA = ROL_ADMINISTRADOR;

/** Roles que pueden llegar a los endpoints de administración de un programa. */
export const ROLES_ADMINISTRAN_PROGRAMA = [ROL_OWNER, ROL_ADMINISTRADOR_PROGRAMA];

export type Actor = Pick<JwtPayload, 'sub' | 'rolNombre' | 'programaId'>;

export function esOwner(actor: Actor | null | undefined): boolean {
  return actor?.rolNombre === ROL_OWNER;
}

export function puedeAdministrarPrograma(actor: Actor | null | undefined, programaId: string): boolean {
  if (!actor) return false;
  if (esOwner(actor)) return true;
  return actor.rolNombre === ROL_ADMINISTRADOR_PROGRAMA && !!actor.programaId && actor.programaId === programaId;
}

/**
 * Pertenece al programa: el owner (todos) o cualquiera cuyo programa de sesión
 * sea este. Basta para LEER lo que el espacio muestra a sus miembros (marca),
 * no para configurarlo.
 */
export function esMiembroDelPrograma(actor: Actor | null | undefined, programaId: string): boolean {
  if (!actor) return false;
  return esOwner(actor) || (!!actor.programaId && actor.programaId === programaId);
}

export function exigirAdministrarPrograma(
  actor: Actor | null | undefined,
  programa: { id: string; nombre: string },
): void {
  if (!puedeAdministrarPrograma(actor, programa.id)) {
    throw new ForbiddenException(`Solo el owner o un administrador de ${programa.nombre} pueden administrarlo.`);
  }
}
