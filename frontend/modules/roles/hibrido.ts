// Modo híbrido (Cerro Verde) en el frontend. Espejo de
// `backend/src/common/roles-hibridos.ts`: un monitorista marcado como híbrido
// deja su rol de siempre en pausa y pasa a trabajar como gabinetista mientras
// el flag esté activo — es un switch temporal, no una suma de los dos frentes
// a la vez. Un solo sentido: un gabinetista no se reasigna a monitorista por
// esta vía.
import type { UsuarioAuth } from '@/types/auth.types';

export const ROL_MONITORISTA = 'monitorista';
export const ROL_GABINETE = 'gabinete';

/** El rol al que pasa `rolNombre` en modo híbrido, o `null` si no aplica.
 *  Un solo sentido: solo monitorista → gabinete. */
export function rolComplementario(rolNombre: string | undefined): string | null {
  const rol = rolNombre?.toLowerCase();
  if (rol === ROL_MONITORISTA) return ROL_GABINETE;
  return null;
}

/** Rol con el que trabaja de hecho un usuario ahora mismo: el complementario
 *  mientras el híbrido está activo, o el suyo si no. Es la lista (de un solo
 *  elemento) contra la que se decide qué módulos y bandejas se le muestran. */
export function rolesEfectivos(rolNombre: string | undefined, hibrido: boolean | undefined): string[] {
  const propio = rolNombre?.toLowerCase() ?? '';
  const efectivo = hibrido ? (rolComplementario(propio) ?? propio) : propio;
  return [efectivo];
}

export function rolesEfectivosDeUsuario(usuario: UsuarioAuth | null | undefined): string[] {
  return rolesEfectivos(usuario?.rol?.nombre, usuario?.hibrido);
}
