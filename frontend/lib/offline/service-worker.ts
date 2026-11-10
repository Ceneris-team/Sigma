'use client';

/**
 * HU-27: registro del Service Worker (`public/sw.js`) que permite reabrir la
 * app sin conexión. Solo en producción: en `next dev` el SW interferiría con
 * la recarga en caliente.
 */

const RUTA_SW = '/sw.js';

/** Pantallas que conviene tener disponibles sin red: las de captura en campo. */
const RUTAS_CAMPO = /\/(campo|cadenas)(\/|$)|^\/login$/;

export function serviceWorkerHabilitado(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    process.env.NODE_ENV === 'production' &&
    window.isSecureContext
  );
}

export async function registrarServiceWorker(): Promise<void> {
  if (!serviceWorkerHabilitado()) return;
  try {
    await navigator.serviceWorker.register(RUTA_SW, { scope: '/' });
  } catch (e) {
    console.warn('[offline] No se pudo registrar el Service Worker', e);
  }
}

const yaPedidas = new Set<string>();

/**
 * Pide al SW guardar el HTML de la pantalla actual. La navegación interna de
 * Next no descarga HTML (solo datos RSC), así que sin esto una pantalla a la
 * que se llegó por un enlace no se podría recargar sin red.
 */
export function cachearPantallaActual(): void {
  if (!serviceWorkerHabilitado() || !navigator.onLine) return;
  const { pathname, href } = window.location;
  if (!RUTAS_CAMPO.test(pathname.replace(/^\/espacios\/[^/]+/, ''))) return;
  if (yaPedidas.has(href)) return;
  yaPedidas.add(href);
  void navigator.serviceWorker.ready.then((reg) => reg.active?.postMessage({ tipo: 'cachear', url: href }));
}

/** Al cerrar sesión: las páginas guardadas no deben quedar para el siguiente
 *  usuario del dispositivo. (Las fichas pendientes NO se borran: son trabajo
 *  de campo sin subir.) */
export function limpiarPantallasGuardadas(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  yaPedidas.clear();
  void navigator.serviceWorker.getRegistration().then((reg) => reg?.active?.postMessage({ tipo: 'limpiar' }));
}
