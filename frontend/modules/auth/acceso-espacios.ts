// Quién entra al selector de proyectos y al panel de configuración de un
// proyecto. Espejo de `backend/src/common/acceso-programa.ts`, que es quien
// de verdad lo hace cumplir (403); aquí solo se evita mostrar pantallas que
// el API iba a rechazar.
//
// - owner: el selector (/seleccionar-espacio), el panel de Ceneris
//   (/organizaciones, HU-46) y el panel de cualquier proyecto.
// - administrador: SOLO el panel de su propio proyecto (el de su sesión), al
//   que llega por el enlace "Configuración del proyecto" de su barra lateral.
//   Nunca el selector.
// - el resto: ninguno de los dos.
import type { UsuarioAuth } from '@/types/auth.types';
import { rutaPanelEspacio, separarRutaEspacio } from '@/lib/rutas-espacio';
import { ROL_OWNER } from './monitorista-access';

export const ROL_ADMINISTRADOR_PROGRAMA = 'administrador';

const RUTA_SELECTOR = '/seleccionar-espacio';
/** Panel de superadministración de Ceneris (HU-46). Solo el owner. */
export const RUTA_PANEL_CENERIS = '/organizaciones';

function dentroDe(pathname: string, ruta: string): boolean {
  return pathname === ruta || pathname.startsWith(`${ruta}/`);
}

/** Panel de configuración del proyecto del usuario, o null si no le toca. */
export function rutaConfiguracionProyecto(usuario: UsuarioAuth | null | undefined): string | null {
  const programa = usuario?.programa;
  if (usuario?.rol?.nombre !== ROL_ADMINISTRADOR_PROGRAMA || !programa?.codigo) return null;
  return rutaPanelEspacio(programa.codigo);
}

/** ¿Puede `usuario` estar en `pathname`? Solo opina sobre el selector y el panel; el resto, sí. */
export function puedeEntrarARutaDeEspacios(usuario: UsuarioAuth | null | undefined, pathname: string): boolean {
  // El panel de Ceneris sigue la regla del selector: solo el owner.
  const enSelector = dentroDe(pathname, RUTA_SELECTOR) || dentroDe(pathname, RUTA_PANEL_CENERIS);
  // La app del espacio (/espacios/[codigo]/…) no es cosa de esta regla; su panel (…/admin) sí.
  const enPanel = separarRutaEspacio(pathname)?.enPanel ?? false;
  if (!enSelector && !enPanel) return true;
  if (usuario?.rol?.nombre === ROL_OWNER) return true;
  if (enSelector) return false;

  const propio = rutaConfiguracionProyecto(usuario);
  return !!propio && (pathname === propio || pathname.startsWith(`${propio}/`));
}
