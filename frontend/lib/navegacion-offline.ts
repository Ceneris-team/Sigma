/**
 * Copia del menú del espacio para abrir la app sin conexión (HU-27, OBS-58).
 *
 * El menú se pide al API en cada carga y su copia normal vive en la pestaña
 * (sessionStorage): al cerrar la pestaña y reabrir sin red no había menú. Esta
 * copia vive en localStorage, por usuario y espacio, y solo se usa cuando el
 * API no responde por falta de conexión; con red siempre manda el API, que la
 * vuelve a escribir. Se borra al cerrar sesión, para que en una tablet
 * compartida el siguiente usuario no vea el menú del anterior.
 *
 * Guarda solo la marca y la lista de módulos del espacio (nombres, íconos y
 * rutas), sin datos de fichas ni de personas.
 */

const PREFIJO = 'sigma:navegacion-offline:';

function clave(usuarioId: string, codigo: string): string {
  return `${PREFIJO}${usuarioId}:${codigo}`;
}

function almacen(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function guardarNavegacionOffline<T>(usuarioId: string, codigo: string, valor: T): void {
  try {
    almacen()?.setItem(clave(usuarioId, codigo), JSON.stringify(valor));
  } catch {
    /* storage lleno o no disponible: sin copia offline, la app sigue igual */
  }
}

export function leerNavegacionOffline<T>(usuarioId: string, codigo: string): T | null {
  try {
    const raw = almacen()?.getItem(clave(usuarioId, codigo));
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** Sin argumentos borra todas (cierre de sesión); con código, las de ese espacio. */
export function borrarNavegacionOffline(codigo?: string): void {
  const s = almacen();
  if (!s) return;
  try {
    Object.keys(s)
      .filter((k) => k.startsWith(PREFIJO) && (!codigo || k.endsWith(`:${codigo}`)))
      .forEach((k) => s.removeItem(k));
  } catch {
    /* storage no disponible */
  }
}

/**
 * Fallo de red (fetch no llegó) o servidor caído: casos en los que se usa la
 * copia. Mismo criterio que el login sin conexión (esFalloDeConectividad en
 * auth.service): el rewrite /api de Next responde 500 si el backend no está.
 */
export function esFalloDeConexion(status: number | undefined): boolean {
  return status === 0 || status === 500 || status === 502 || status === 503 || status === 504;
}
