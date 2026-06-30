'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';

const STORAGE_KEY = 'lumina-modo-claro';

interface LuminaThemeContextValue {
  modoClaro: boolean;
  toggle: () => void;
}

export const LuminaThemeContext = createContext<LuminaThemeContextValue | null>(null);

export function useLuminaThemeState() {
  const [modoClaro, setModoClaro] = useState(false);

  useEffect(() => {
    // localStorage no existe en SSR; no se puede leer en un inicializador
    // perezoso sin provocar un mismatch de hidratación, así que se difiere
    // la lectura a este efecto de montaje.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setModoClaro(localStorage.getItem(STORAGE_KEY) === 'true');
  }, []);

  const toggle = useCallback(() => {
    setModoClaro((prev) => {
      const next = !prev;
      localStorage.setItem(STORAGE_KEY, String(next));
      return next;
    });
  }, []);

  return { modoClaro, toggle };
}

export function useLuminaTheme() {
  const context = useContext(LuminaThemeContext);
  if (!context) {
    throw new Error('useLuminaTheme debe usarse dentro de LuminaThemeWrapper');
  }
  return context;
}
