// Modo día/noche de los entornos DEMO del dashboard de San Martín.
//
// Solo existe dentro de un demo: la preferencia se guarda por código de
// programa (`sigma:tema:DEMO-SM`) y `useTemaDemo()` devuelve null fuera de un
// demo, así el San Martín real conserva su comportamiento de siempre (modo
// claro por defecto, panel de personalización).
import { useSyncExternalStore } from 'react';
import { getProgramaActivo } from './programa-activo';

export type TemaDemo = 'light' | 'dark';

const EVENTO = 'sigma:tema-demo';

function clave(codigo: string): string {
  return `sigma:tema:${codigo}`;
}

/** Tema del demo activo, o null si no hay un demo abierto. */
export function getTemaDemo(): TemaDemo | null {
  const activo = getProgramaActivo();
  if (!activo?.esDemo) return null;
  try {
    return window.localStorage.getItem(clave(activo.codigo)) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function setTemaDemo(tema: TemaDemo): void {
  const activo = getProgramaActivo();
  if (!activo?.esDemo || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(clave(activo.codigo), tema);
  } catch {
    /* storage no disponible */
  }
  window.dispatchEvent(new Event(EVENTO));
}

function suscribir(callback: () => void): () => void {
  window.addEventListener(EVENTO, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(EVENTO, callback);
    window.removeEventListener('storage', callback);
  };
}

/** Tema del demo activo (reactivo). null = no estamos en un demo. */
export function useTemaDemo(): TemaDemo | null {
  return useSyncExternalStore(suscribir, getTemaDemo, () => null);
}
