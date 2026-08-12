// Modo híbrido (Cerro Verde) en el frontend. Espejo de
// `backend/src/common/roles-hibridos.ts`: un monitorista o gabinetista marcado
// como híbrido suma el rol complementario, sin dejar de tener el suyo.
import type { UsuarioAuth } from '@/types/auth.types';

export const ROL_MONITORISTA = 'monitorista';
export const ROL_GABINETE = 'gabinete';

/** El rol que el modo híbrido le suma a `rolNombre`, o `null` si no aplica. */
export function rolComplementario(rolNombre: string | undefined): string | null {
  const rol = rolNombre?.toLowerCase();
  if (rol === ROL_MONITORISTA) return ROL_GABINETE;
  if (rol === ROL_GABINETE) return ROL_MONITORISTA;
  return null;
}

/** Roles con los que trabaja de hecho un usuario. Es la lista contra la que se
 *  decide qué módulos y bandejas se le muestran. */
export function rolesEfectivos(rolNombre: string | undefined, hibrido: boolean | undefined): string[] {
  const propio = rolNombre?.toLowerCase() ?? '';
  const complemento = hibrido ? rolComplementario(propio) : null;
  return complemento ? [propio, complemento] : [propio];
}

export function rolesEfectivosDeUsuario(usuario: UsuarioAuth | null | undefined): string[] {
  return rolesEfectivos(usuario?.rol?.nombre, usuario?.hibrido);
}
