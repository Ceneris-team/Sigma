/**
 * Modo híbrido (Cerro Verde).
 *
 * Reasignación temporal EN UN SOLO SENTIDO: un monitorista marcado como
 * híbrido (`usuarios.hibrido`, ver 0066) deja de trabajar en su rol de
 * siempre y pasa a trabajar como gabinetista mientras el flag esté activo —
 * no es que sume los dos frentes, es que se le presta a gabinete por un
 * plazo. No se le cambia el rol en `usuarios.rol_id` (para que al apagarlo —
 * a mano o porque venció el plazo — vuelva solo a lo que tenía), pero
 * mientras dura, SUS permisos de monitorista quedan suspendidos y en su
 * lugar aplican los de gabinete.
 *
 * Un gabinetista NO se puede pasar a monitorista por esta vía — el pedido del
 * cliente es cubrir gabinete con monitoristas en días sueltos, no al revés —
 * así que el flag `hibrido` solo tiene efecto sobre un usuario cuyo rol base
 * es monitorista; ver `ROL_HIBRIDABLE` y `rolComplementario`.
 *
 * Lo activa el líder de proyecto o el supervisor desde el módulo "Equipo de
 * trabajo"; el efecto tiene que ser inmediato, sin pedirle al usuario que
 * cierre sesión, así que la decisión NO se apoya en el JWT (que se firma en
 * el login y ya no cambia): para monitoristas el permiso vigente se resuelve
 * siempre contra la base. Ver `PermisosGuard`.
 */
import { and, eq } from 'drizzle-orm';

import { db } from '../db/client';
import { permisos, roles, rolesPermisos, usuarios } from '../db/schema';

export const ROL_MONITORISTA = 'monitorista';
export const ROL_GABINETE = 'gabinete';

/** Único rol que se puede marcar como híbrido. Mantenido como arreglo (no un
 *  solo string) para no romper a quien ya hace `.includes(rol)` sobre él. */
export const ROLES_HIBRIDABLES: string[] = [ROL_MONITORISTA];

/** El rol al que pasa `rolNombre` en modo híbrido, o `null` si no aplica.
 *  Un solo sentido: solo monitorista → gabinete. Un gabinetista nunca tiene
 *  complementario (`null`), así que aunque su flag `hibrido` quedara en `true`
 *  por datos viejos, no tiene ningún efecto — ver `ROLES_HIBRIDABLES`. */
export function rolComplementario(rolNombre: string): string | null {
  if (rolNombre === ROL_MONITORISTA) return ROL_GABINETE;
  return null;
}

/** El rol con el que trabaja de hecho un usuario ahora mismo: el complementario
 *  mientras el híbrido está activo, o el suyo si no. Es lo que la UI usa para
 *  decidir qué bandejas mostrar — un híbrido no ve las dos, ve la del rol que
 *  le toca en este momento. Se mantiene como arreglo (no un solo string) para
 *  no romper a quien ya hace `.includes(rol)` sobre el resultado. */
export function rolesEfectivos(rolNombre: string, hibrido: boolean): string[] {
  const efectivo = hibrido ? (rolComplementario(rolNombre) ?? rolNombre) : rolNombre;
  return [efectivo];
}

/**
 * ¿El usuario hibridable (monitorista) tiene `modulo.accion` en este
 * momento? Se consulta contra la base en vez de confiar en la lista de
 * permisos del JWT porque, a diferencia de un rol normal, el suyo puede haber
 * quedado suspendido por un híbrido activado DESPUÉS del login — y el JWT no
 * se actualiza sin volver a iniciar sesión.
 *
 * Sin híbrido activo: se resuelve contra `permisosJwt`, la lista de su propio
 * rol tal cual la firmó el login (evita una segunda consulta cuando no hay
 * nada especial que resolver). Con híbrido activo: sus permisos propios NO
 * cuentan — se resuelve solo contra los del rol complementario, que es con el
 * que está trabajando mientras dure el plazo.
 *
 * Revisa `hibridoExpiraEn` acá mismo, en vez de confiar solo en el cron de
 * `EquipoTrabajoExpiracionCron`: el cron corre cada 15 minutos y es el que
 * limpia el flag para que la UI deje de mostrar las pestañas del rol prestado,
 * pero si llegara a fallar un tick (reinicio, hiccup de BD), este chequeo es
 * la última línea de defensa para que el préstamo no sobreviva al plazo.
 */
export async function permisoVigentePorHibrido(
  usuarioId: string,
  rolNombreJwt: string,
  permisosJwt: string[],
  modulo: string,
  accion: string,
): Promise<boolean> {
  const clave = `${modulo}:${accion}`;

  const [fila] = await db
    .select({ hibrido: usuarios.hibrido, hibridoExpiraEn: usuarios.hibridoExpiraEn })
    .from(usuarios)
    .where(eq(usuarios.id, usuarioId))
    .limit(1);

  const hibridoVigente =
    !!fila?.hibrido && !(fila.hibridoExpiraEn && new Date(fila.hibridoExpiraEn) <= new Date());

  if (!hibridoVigente) return permisosJwt.includes(clave);

  const complemento = rolComplementario(rolNombreJwt);
  if (!complemento) return permisosJwt.includes(clave);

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
