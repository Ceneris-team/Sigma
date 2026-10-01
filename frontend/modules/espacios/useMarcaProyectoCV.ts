'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { getProgramaActivo } from '@/lib/programa-activo';
import type { ModuloEspacioId } from './types';

/** Identidad visual del proyecto que se pinta con el diseño de Cerro Verde. */
export interface MarcaProyectoCV {
  nombre: string;
  /** Nombre de Material Symbols (el mismo que se eligió al crear el proyecto). */
  icono: string;
  /** "r, g, b" para usar dentro de rgba(...). */
  colorRgb: string;
  /** Módulos activos del proyecto; null = no se filtra (Cerro Verde real). */
  modulos: Set<ModuloEspacioId> | null;
}

export const MARCA_CERRO_VERDE: MarcaProyectoCV = {
  nombre: 'Cerro Verde',
  icono: 'park',
  colorRgb: '255, 225, 108',
  modulos: null,
};

interface ConfiguracionEspacioApi {
  nombre: string;
  icono: string;
  colorRgb: string;
  modulosActivos: string[];
}

/** Helpers de color a partir de "r, g, b". */
export function acento(colorRgb: string) {
  return {
    solido: `rgb(${colorRgb})`,
    alfa: (a: number) => `rgba(${colorRgb}, ${a})`,
  };
}

/**
 * Marca del proyecto activo. Un entorno demo hereda el diseño de Cerro Verde
 * pero con SU nombre, icono, color y módulos (los que se marcaron al crearlo).
 * El endpoint de configuración es solo del owner: si falla (otro rol) o aún no
 * respondió, se pinta con la marca de Cerro Verde sin tocar nada.
 */
export function useMarcaProyectoCV(): MarcaProyectoCV {
  const [marca, setMarca] = useState<MarcaProyectoCV>(MARCA_CERRO_VERDE);

  useEffect(() => {
    const activo = getProgramaActivo();
    if (!activo?.esDemo) return;
    let cancelado = false;
    apiFetch<ConfiguracionEspacioApi>(`/configuracion-espacio/${encodeURIComponent(activo.codigo)}`)
      .then((c) => {
        if (cancelado) return;
        setMarca({
          nombre: c.nombre,
          icono: c.icono,
          colorRgb: c.colorRgb,
          modulos: new Set(c.modulosActivos as ModuloEspacioId[]),
        });
      })
      .catch(() => {
        if (!cancelado) setMarca({ ...MARCA_CERRO_VERDE, nombre: activo.nombre || activo.codigo });
      });
    return () => {
      cancelado = true;
    };
  }, []);

  return marca;
}
