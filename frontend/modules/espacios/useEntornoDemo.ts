'use client';

import { useSyncExternalStore } from 'react';
import { getProgramaActivo } from '@/lib/programa-activo';
import { authService } from '@/modules/auth/services/auth.service';

// localStorage no existe en SSR: se lee solo en cliente (snapshot del servidor = null)
// para no provocar un mismatch de hidratación.
function leerNombreDemo(): string | null {
  const activo = getProgramaActivo();
  if (activo?.esDemo) return activo.nombre || activo.codigo;
  const usuario = authService.getUsuario();
  if (usuario?.programa?.esDemo) return usuario.programa.nombre || usuario.programa.codigo;
  return null;
}

function suscribir(callback: () => void): () => void {
  window.addEventListener('storage', callback);
  return () => window.removeEventListener('storage', callback);
}

/**
 * Nombre del entorno demo activo, o null cuando se está en un espacio real.
 * Es demo si el espacio abierto por el owner lo es, o si el programa del
 * usuario logueado lo es. Lo usan el aviso "ENTORNO DEMO" y los módulos que
 * solo existen dentro de los demos (p. ej. Análisis de datos de CV).
 */
export function useNombreEntornoDemo(): string | null {
  return useSyncExternalStore(suscribir, leerNombreDemo, () => null);
}

export function useEsEntornoDemo(): boolean {
  return useNombreEntornoDemo() !== null;
}
