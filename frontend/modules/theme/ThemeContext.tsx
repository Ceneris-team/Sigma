'use client';

import { createContext, useContext, useEffect, useSyncExternalStore, ReactNode } from 'react';

/**
 * Tema de día/noche de TODA la plataforma (Fase 3, tarea 1).
 *
 * Un solo provider y un solo sistema de tokens: los `--lg-*` de
 * components/espacios/theme/lumina-glass.css (`.lumina-glass` es la paleta
 * oscura, `.lumina-light` la sobreescribe en claro). Lo montan los tres
 * grupos de rutas de antes de la Fase 3 y (espacios) — y todos leen y
 * escriben la misma preferencia, `sigma:tema`.
 *
 * Mientras las pantallas del motor pdf_descriptor sigan pintando con sus tokens propios
 * (`--pg-*` de app/globals.css y la variante `dark:` de Tailwind), el modo
 * noche también pone `.sigma-dark` en el contenedor y `.dark` en <html>: es la
 * misma preferencia aplicada a los dos juegos de tokens, no un segundo tema.
 */
type Theme = 'light' | 'dark';

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const STORAGE_KEY = 'sigma:tema';

/**
 * Claves de antes de la unificación. Se leen UNA vez para no perder la
 * preferencia de nadie y se borran:
 * - Preferencia histórica de la barra de plantillas ('light' | 'dark').
 * - 'lumina-modo-claro' ('true' | 'false'): el selector y el panel de espacios.
 * - 'sigma:tema:<CODIGO>' ('light' | 'dark'): el día/noche de cada demo.
 */
function migrarClavesViejas(storage: Storage): Theme | null {
  let tema: Theme | null = null;
  const anterior = storage.getItem('cerro-verde-theme');
  if (anterior === 'light' || anterior === 'dark') tema = anterior;
  const lumina = storage.getItem('lumina-modo-claro');
  if (!tema && (lumina === 'true' || lumina === 'false')) tema = lumina === 'true' ? 'light' : 'dark';
  const porDemo = Object.keys(storage).filter((k) => k.startsWith(`${STORAGE_KEY}:`));
  for (const k of porDemo) {
    const v = storage.getItem(k);
    if (!tema && (v === 'light' || v === 'dark')) tema = v;
  }
  for (const k of ['cerro-verde-theme', 'lumina-modo-claro', ...porDemo]) storage.removeItem(k);
  return tema;
}

function leerTemaInicial(): Theme {
  if (typeof window === 'undefined') return 'light';
  try {
    const storage = window.localStorage;
    const guardado = storage.getItem(STORAGE_KEY);
    if (guardado === 'light' || guardado === 'dark') return guardado;
    const migrado = migrarClavesViejas(storage);
    if (migrado) storage.setItem(STORAGE_KEY, migrado);
    return migrado ?? 'light';
  } catch {
    return 'light';
  }
}

let listeners: Array<() => void> = [];
let currentTheme: Theme = leerTemaInicial();

function subscribe(callback: () => void) {
  listeners.push(callback);
  return () => {
    listeners = listeners.filter((l) => l !== callback);
  };
}

function getSnapshot(): Theme {
  return currentTheme;
}

function getServerSnapshot(): Theme {
  return 'light';
}

function setThemeStore(theme: Theme) {
  if (theme === currentTheme) return;
  currentTheme = theme;
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    /* storage no disponible: el cambio dura lo que la pestaña */
  }
  listeners.forEach((l) => l());
}

function toggleThemeStore() {
  setThemeStore(currentTheme === 'light' ? 'dark' : 'light');
}

if (typeof window !== 'undefined') {
  // Otra pestaña cambió el tema: se sigue aquí también.
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY || (e.newValue !== 'light' && e.newValue !== 'dark')) return;
    currentTheme = e.newValue;
    listeners.forEach((l) => l());
  });
}

export function ThemeProvider({
  children,
  className = '',
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const oscuro = theme === 'dark';

  // La variante `dark:` de Tailwind cuelga de `.dark` (app/globals.css), y
  // los modales con portal se montan fuera del contenedor: va en <html>.
  useEffect(() => {
    document.documentElement.classList.toggle('dark', oscuro);
    return () => document.documentElement.classList.remove('dark');
  }, [oscuro]);

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme: toggleThemeStore, setTheme: setThemeStore }}>
      <div
        className={`lumina-glass ${oscuro ? 'sigma-dark' : 'lumina-light'} ${className}`}
        style={style}
      >
        {children}
      </div>
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
