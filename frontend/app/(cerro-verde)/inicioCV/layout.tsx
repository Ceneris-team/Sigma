'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { IconSun, IconMoon } from '@tabler/icons-react';
import { CerroVerdeSidebar } from '@/components/cerro-verde/CerroVerdeSidebar';
import { useTheme } from '@/modules/theme/ThemeContext';

const TITULOS: Record<string, string> = {
  '/inicioCV': 'Inicio',
  '/inicioCV/personal': 'Personal',
  '/inicioCV/nueva-ficha': 'Cadenas',
  '/inicioCV/catalogos': 'Catálogos',
  '/inicioCV/informes': 'Informes',
  '/inicioCV/cadena-multiple': 'Cadena múltiple',
};

/** Fichas de campo que se muestran a pantalla completa: sin barra lateral y sin
 *  margen, para que el formato ocupe todo el ancho. Su propia cabecera ya trae
 *  el botón «Regresar», que es la salida de la pantalla. */
const RUTAS_PANTALLA_COMPLETA = ['/inicioCV/gases-voc', '/inicioCV/gases-voc-blackline', '/inicioCV/iluminacion'];

function tituloPorRuta(pathname: string): string {
  if (TITULOS[pathname]) return TITULOS[pathname];
  const match = Object.keys(TITULOS).find((k) => k !== '/inicioCV' && pathname.startsWith(k));
  return match ? TITULOS[match] : 'Cerro Verde';
}

export default function InicioCerroVerdeLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const titulo = tituloPorRuta(pathname);
  const { theme, toggleTheme } = useTheme();
  // Las versiones históricas (`?version=campo|oficina|gabinete`, ver
  // `CvRevisionFichaModal` → `VersionOverlay`) se abren dentro de un iframe en
  // otro modal: ahí no debe verse NADA del shell de la app (ni barra lateral
  // ni topbar) — dos niveles de modal con su propia navegación adentro es
  // confuso, y la propia ficha ya trae su cabecera con REGRESAR/cerrar.
  const esVersionHistorica = !!searchParams.get('version');
  const pantallaCompleta = RUTAS_PANTALLA_COMPLETA.some((r) => pathname.startsWith(r)) || esVersionHistorica;

  const CV_ACCENT = 'rgb(255, 225, 108)';

  return (
    <div className="min-h-screen w-full">
      {!pantallaCompleta && <CerroVerdeSidebar />}

      <div className={`flex min-h-screen flex-col ${pantallaCompleta ? '' : 'ml-[250px]'}`}>
        {!esVersionHistorica && (
          // Topbar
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
        )}

        <main className={pantallaCompleta ? 'flex-1' : 'flex-1 p-6 md:p-10'}>{children}</main>
      </div>
    </div>
  );
}
