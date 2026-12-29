'use client';

import { IconMoon, IconSun } from '@tabler/icons-react';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { useTheme } from '@/modules/theme/ThemeContext';

interface AppHeaderProps {
  /** Presente solo cuando el header se renderiza dentro de un proyecto activo. */
  onSalirDelProyecto?: () => void;
}

export function AppHeader({ onSalirDelProyecto }: AppHeaderProps) {
  const { usuario } = useAuth();
  const { theme, toggleTheme: toggleModoClaro } = useTheme();
  const modoClaro = theme === 'light';

  const rolEtiqueta = usuario?.rol?.etiqueta || 'Usuario';

  return (
    <header className="fixed top-0 left-0 w-full h-16 flex justify-between items-center px-4 sm:px-6 bg-[var(--lg-surface)]/50 backdrop-blur-xl border-b border-white/5 z-50">
      <span className="font-bold text-lg sm:text-2xl text-[var(--lg-primary)] tracking-tight">Sistema Sigma</span>
      <div className="flex items-center gap-3 sm:gap-6">
        <div className="hidden sm:flex items-center gap-2 bg-[var(--lg-secondary-container)]/20 border border-[var(--lg-secondary)]/30 px-3 py-1 rounded-full shadow-[0_0_15px_rgba(232,179,255,0.2)]">
          <span className="material-symbols-outlined text-[var(--lg-secondary)]" style={{ fontSize: 16 }}>
            diamond
          </span>
          <span className="text-xs font-semibold text-[var(--lg-secondary)] uppercase tracking-widest">
            {rolEtiqueta}
          </span>
        </div>

        <button
          onClick={toggleModoClaro}
          className="flex items-center gap-2 text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-primary)] transition-colors"
          aria-label={modoClaro ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro'}
        >
          {modoClaro ? <IconMoon size={20} /> : <IconSun size={20} />}
        </button>

        {onSalirDelProyecto && (
          <button
            onClick={onSalirDelProyecto}
            className="flex items-center gap-2 text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-primary)] transition-colors"
            aria-label="Salir del proyecto"
            title="Salir del proyecto"
          >
            <span className="material-symbols-outlined" style={{ fontSize: 20 }}>
              logout
            </span>
          </button>
        )}
      </div>
    </header>
  );
}
