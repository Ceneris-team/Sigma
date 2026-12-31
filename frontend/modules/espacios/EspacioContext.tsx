'use client';

import { createContext, useContext } from 'react';
import type { Espacio } from './types';

type CambiosEspacio = Partial<
  Pick<
    Espacio,
    | 'colorRgb'
    | 'imagenUrl'
    | 'ubicacion'
    | 'responsable'
    | 'nombre'
    | 'codigo'
    | 'modulos'
    | 'estado'
    | 'presetFicha'
    | 'iaHabilitada'
    | 'normaGases'
  >
>;

interface EspacioContextValue {
  espacio: Espacio;
  recargar: () => Promise<void>;
  actualizar: (cambios: CambiosEspacio) => Promise<Espacio>;
  /** Enciende o apaga un solo módulo (422 con el motivo si rompe una dependencia). */
  cambiarModulo: (clave: string, activo: boolean) => Promise<Espacio>;
}

export const EspacioContext = createContext<EspacioContextValue | null>(null);

export function useEspacioContext(): EspacioContextValue {
  const ctx = useContext(EspacioContext);
  if (!ctx) throw new Error('useEspacioContext debe usarse dentro de EspacioProvider');
  return ctx;
}
