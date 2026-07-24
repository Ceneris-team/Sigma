'use client';

import { usePathname } from 'next/navigation';
import { IconSun, IconMoon } from '@tabler/icons-react';
import { CerroVerdeSidebar } from '@/components/cerro-verde/CerroVerdeSidebar';
import { useTheme } from '@/modules/theme/ThemeContext';

const TITULOS: Record<string, string> = {
  '/inicioCV': 'Inicio',
  '/inicioCV/proyectos': 'Proyectos',
  '/inicioCV/personal': 'Personal',
  '/inicioCV/equipos': 'Equipos',
  '/inicioCV/nueva-ficha': 'Fichas de campo',
  '/inicioCV/catalogos': 'Catálogos',
  '/inicioCV/cadena-multiple': 'Cadena múltiple',
};

function tituloPorRuta(pathname: string): string {
  if (TITULOS[pathname]) return TITULOS[pathname];
  const match = Object.keys(TITULOS).find((k) => k !== '/inicioCV' && pathname.startsWith(k));
  return match ? TITULOS[match] : 'Cerro Verde';
}

export default function InicioCerroVerdeLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const titulo = tituloPorRuta(pathname);
  const { theme, toggleTheme } = useTheme();

  const CV_ACCENT = 'rgb(255, 225, 108)';

  return (
    <div className="min-h-screen w-full">
      <CerroVerdeSidebar />

      <div className="ml-[250px] flex min-h-screen flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-30 flex h-[74px] items-center justify-between border-b border-[var(--lg-overlay-border)] bg-[var(--lg-surface)]/90 px-8 backdrop-blur-xl">
          <h1 className="text-lg font-semibold text-[var(--lg-on-surface)]">{titulo}</h1>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={toggleTheme}
              className="flex items-center justify-center h-10 w-10 rounded-lg border border-[var(--lg-overlay-border)] text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] hover:bg-[var(--lg-overlay-medium)] transition-colors"
              aria-label={`Cambiar a modo ${theme === 'light' ? 'oscuro' : 'claro'}`}
            >
              {theme === 'light' ? <IconMoon size={18} /> : <IconSun size={18} />}
            </button>
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wider"
              style={{
                color: CV_ACCENT,
                background: 'rgba(255, 225, 108, 0.10)',
                border: '1px solid rgba(255, 225, 108, 0.25)',
              }}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: CV_ACCENT }} />
              Proyecto Cerro Verde
            </span>
          </div>
        </header>

        <main className="flex-1 p-6 md:p-10">{children}</main>
      </div>
    </div>
  );
}
