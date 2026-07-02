'use client';

import { createContext, useContext, useSyncExternalStore, ReactNode } from 'react';

type Theme = 'light' | 'dark';

interface ThemeContextType {
  theme: Theme;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const STORAGE_KEY = 'cerro-verde-theme';

let listeners: Array<() => void> = [];
let currentTheme: Theme =
  typeof window !== 'undefined' && localStorage.getItem(STORAGE_KEY) === 'dark' ? 'dark' : 'light';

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

function toggleThemeStore() {
  currentTheme = currentTheme === 'light' ? 'dark' : 'light';
  localStorage.setItem(STORAGE_KEY, currentTheme);
  listeners.forEach((l) => l());
}

export function ThemeProvider({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme: toggleThemeStore }}>
      {/* .lumina-glass es la paleta oscura base; .lumina-light la sobreescribe
          cuando el tema activo es claro (mismo mecanismo que usa (espacios)). */}
      <div className={`lumina-glass ${theme === 'light' ? 'lumina-light' : ''} ${className}`}>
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
