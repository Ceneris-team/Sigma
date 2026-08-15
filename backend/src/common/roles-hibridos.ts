/**
 * Modo híbrido (Cerro Verde).
 *
 * Un monitorista o gabinetista marcado como híbrido (`usuarios.hibrido`, ver
 * 0066) trabaja en los dos frentes: llena fichas en campo Y revisa/aprueba las
 * de gabinete. No se le cambia el rol — sigue teniendo el suyo en `usuarios.rol_id`
 * — sino que se le suman los permisos del rol complementario.
 *
 * Lo activa el líder de proyecto o el supervisor desde el módulo "Equipo de
 * trabajo"; el efecto tiene que ser inmediato, sin pedirle al usuario que
 * cierre sesión, así que los permisos extra NO viajan en el JWT (que se firma
 * en el login y ya no cambia): se resuelven contra la base cuando el permiso
 * pedido no está en la lista del token. Ver `PermisosGuard`.
 */
import { and, eq } from 'drizzle-orm';

import { db } from '../db/client';
import { permisos, roles, rolesPermisos, usuarios } from '../db/schema';

export const ROL_MONITORISTA = 'monitorista';
export const ROL_GABINETE = 'gabinete';

/** Roles que el modo híbrido puede combinar. Para cualquier otro rol el flag
 *  no significa nada (un líder ya ve las dos bandejas por su propio rol). */
export const ROLES_HIBRIDABLES: string[] = [ROL_MONITORISTA, ROL_GABINETE];

/** El rol que el modo híbrido le suma a `rolNombre`, o `null` si no aplica. */
export function rolComplementario(rolNombre: string): string | null {
  if (rolNombre === ROL_MONITORISTA) return ROL_GABINETE;
  if (rolNombre === ROL_GABINETE) return ROL_MONITORISTA;
  return null;
}

/** Roles con los que trabaja de hecho un usuario: el suyo, más el complementario
 *  si es híbrido. Es la lista que la UI usa para decidir qué bandejas mostrar. */
export function rolesEfectivos(rolNombre: string, hibrido: boolean): string[] {
  const complemento = hibrido ? rolComplementario(rolNombre) : null;
  return complemento ? [rolNombre, complemento] : [rolNombre];
}

/**
 * ¿El usuario tiene `modulo.accion` gracias a su modo híbrido? Solo se consulta
 * cuando el permiso no estaba en el JWT, así que el costo extra recae en el
 * caso raro (híbrido) y no en cada request.
 *
 * Revisa `hibridoExpiraEn` acá mismo, en vez de confiar solo en el cron de
 * `EquipoTrabajoExpiracionCron`: el cron corre cada 15 minutos y es el que
 * limpia el flag para que la UI deje de mostrar las pestañas extra, pero si
 * llegara a fallar un tick (reinicio, hiccup de BD), este chequeo es la
 * última línea de defensa para que el permiso elevado no sobreviva al plazo.
 */
export async function tienePermisoPorHibrido(
  usuarioId: string,
  modulo: string,
  accion: string,
): Promise<boolean> {
  const [fila] = await db
    .select({ hibrido: usuarios.hibrido, hibridoExpiraEn: usuarios.hibridoExpiraEn, rolNombre: roles.nombre })
    .from(usuarios)
    .innerJoin(roles, eq(usuarios.rolId, roles.id))
    .where(eq(usuarios.id, usuarioId))
    .limit(1);

  if (!fila?.hibrido) return false;
  if (fila.hibridoExpiraEn && new Date(fila.hibridoExpiraEn) <= new Date()) return false;

  const complemento = rolComplementario(fila.rolNombre);
  if (!complemento) return false;

  const [permiso] = await db
    .select({ id: permisos.id })
    .from(rolesPermisos)
    .innerJoin(roles, eq(rolesPermisos.rolId, roles.id))
    .innerJoin(permisos, eq(rolesPermisos.permisoId, permisos.id))
    .where(
      and(
        eq(roles.nombre, complemento),
        eq(permisos.modulo, modulo),
        eq(permisos.accion, accion),
      ),
    )
    .limit(1);

  return !!permiso;
}
