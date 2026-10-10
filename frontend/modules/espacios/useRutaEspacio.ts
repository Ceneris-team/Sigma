'use client';

import { useCallback } from 'react';
import { useParams } from 'next/navigation';
import { rutaEspacio, separarRutaEspacio } from '@/lib/rutas-espacio';
import { codigoProgramaDeSesion } from './useEspacioActivo';

/** Código del espacio de la URL (/espacios/[codigo]/…), o null fuera de un espacio. */
export function useCodigoEspacio(): string | null {
  const params = useParams<{ codigo?: string }>();
  return params?.codigo ? decodeURIComponent(params.codigo) : null;
}

/**
 * `ruta('/campo/firmas/1')` → '/espacios/ABC/campo/firmas/1': enlaces dentro
 * del espacio en el que se está. Fuera de uno (selector, login) usa el de la
 * sesión.
 */
export function useRutaEspacio(): (ruta: string) => string {
  const codigo = useCodigoEspacio();
  return useCallback(
    (ruta: string) => {
      const c = codigo ?? codigoProgramaDeSesion();
      return c ? rutaEspacio(c, ruta) : ruta;
    },
    [codigo],
  );
}

/**
 * Lo mismo sin hook, para manejadores y funciones sueltas: toma el código de
 * la URL actual. Las pantallas de un espacio solo se pintan en el cliente (el
 * layout de /espacios/[codigo] espera a alinear la sesión), así que aquí
 * siempre hay `window`; fuera de un espacio usa el de la sesión, y sin ninguno
 * devuelve la ruta tal cual, que el proxy redirige al espacio de la sesión.
 */
export function enEspacio(ruta: string): string {
  const deUrl = typeof window === 'undefined' ? null : separarRutaEspacio(window.location.pathname)?.codigo;
  const codigo = deUrl ?? codigoProgramaDeSesion();
  return codigo ? rutaEspacio(codigo, ruta) : ruta;
}
