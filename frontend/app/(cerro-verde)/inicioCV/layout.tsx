'use client';

import { Suspense } from 'react';
import { DemoBadge } from '@/components/layout/DemoBadge';
import { usePathname, useSearchParams } from 'next/navigation';
import { IconSun, IconMoon } from '@tabler/icons-react';
import { CerroVerdeSidebar } from '@/components/cerro-verde/CerroVerdeSidebar';
import { useTheme } from '@/modules/theme/ThemeContext';
import { acento, useMarcaProyectoCV } from '@/modules/espacios/useMarcaProyectoCV';

const TITULOS: Record<string, string> = {
  '/inicioCV': 'Inicio',
  '/inicioCV/personal': 'Personal',
  '/inicioCV/nueva-ficha': 'Cadenas',
  '/inicioCV/catalogos': 'Catálogos',
  '/inicioCV/informes': 'Informes',
  '/inicioCV/cadena-multiple': 'Cadena múltiple',
  '/inicioCV/analisis-datos': 'Análisis de datos',
};

function tituloPorRuta(pathname: string): string {
  if (TITULOS[pathname]) return TITULOS[pathname];
  const match = Object.keys(TITULOS).find((k) => k !== '/inicioCV' && pathname.startsWith(k));
  return match ? TITULOS[match] : 'Cerro Verde';
}

function Shell({
  esVersionHistorica,
  children,
}: {
  esVersionHistorica: boolean;
  children?: React.ReactNode;
}) {
  const pathname = usePathname();
  const marca = useMarcaProyectoCV();
  const tituloRuta = tituloPorRuta(pathname);
  const titulo = tituloRuta === 'Cerro Verde' ? marca.nombre : tituloRuta;
  const { theme, toggleTheme } = useTheme();

  const CV = acento(marca.colorRgb, theme === 'light');

  return (
    <div className="min-h-screen w-full">
      {!esVersionHistorica && <CerroVerdeSidebar />}

      <div className={`flex min-h-screen flex-col ${esVersionHistorica ? '' : 'ml-[250px]'}`}>
        {!esVersionHistorica && (
          // Topbar
          <header
            style={{ visibility: marca.resuelta ? 'visible' : 'hidden' }}
            className="sticky top-0 z-30 flex h-[74px] items-center justify-between border-b border-[var(--lg-overlay-border)] bg-[var(--lg-surface)]/90 px-8 backdrop-blur-xl"
          >
            <div className="flex items-center gap-3">
              <h1 className="text-lg font-semibold text-[var(--lg-on-surface)]">{titulo}</h1>
              <DemoBadge />
            </div>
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
                  color: CV.solido,
                  background: CV.alfa(0.1),
                  border: `1px solid ${CV.alfa(0.25)}`,
                }}
              >
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: CV.solido }} />
                Proyecto {marca.nombre}
              </span>
            </div>
          </header>
        )}

        <main className={esVersionHistorica ? 'flex-1' : 'flex-1 p-6 md:p-10'}>{children}</main>
      </div>
    </div>
  );
}

function ShellSegunUrl({ children }: { children: React.ReactNode }) {
  const searchParams = useSearchParams();
  // Las versiones históricas (`?version=campo|oficina|gabinete`, ver
  // `CvRevisionFichaModal` → `VersionOverlay`) se abren dentro de un iframe en
  // otro modal: ahí no debe verse NADA del shell de la app (ni barra lateral
  // ni topbar) — dos niveles de modal con su propia navegación adentro es
  // confuso. Cuando la ficha viene incrustada en esa ventana (`?incrustado=1`)
  // también oculta su propio REGRESAR: la salida es el botón CERRAR de la
  // ventana. Abierta como página normal (p. ej. "Ver" de Revisadas), REGRESAR
  // sigue visible porque es la única salida.
  // Todas las demás rutas (incluidas TODAS las fichas de agente) comparten un
  // solo formato con barra lateral + topbar — antes unas pocas fichas
  // (Gases VOC, Gases VOC Blackline, Iluminación) se mostraban a pantalla
  // completa sin barra lateral, lo que las hacía ver como una app distinta.
  const esVersionHistorica = !!searchParams.get('version');

  return <Shell esVersionHistorica={esVersionHistorica}>{children}</Shell>;
}

export default function InicioCerroVerdeLayout({ children }: { children: React.ReactNode }) {
  // `useSearchParams()` obliga a Next a renderizar en cliente y necesita un
  // Suspense POR ENCIMA. El que ya trae cada página no sirve: este layout las
  // envuelve, así que su boundary queda por debajo del hook y `next build`
  // rompía el pre-render de todas las rutas de /inicioCV, una por corrida
  // ("useSearchParams() should be wrapped in a suspense boundary").
  //
  // El fallback no pinta barra lateral ni topbar a propósito: en el HTML
  // estático todavía no se sabe si la URL trae `?version=`, y adivinar que no
  // haría parpadear el shell completo dentro del iframe de "Ver versión".
  // Como toda la app es client-side, ese HTML ya iba en blanco de todos modos.
  return (
    <Suspense fallback={<div className="min-h-screen w-full" />}>
      <ShellSegunUrl>{children}</ShellSegunUrl>
    </Suspense>
  );
}
