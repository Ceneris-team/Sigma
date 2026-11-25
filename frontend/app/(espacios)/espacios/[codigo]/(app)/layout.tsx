'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/shell/AppShell';

function ShellSegunUrl({ children }: { children: React.ReactNode }) {
  const searchParams = useSearchParams();
  // Las versiones históricas de una ficha (`?version=campo|oficina|gabinete`,
  // ver `PlantillaRevisionFichaModal` → `VersionOverlay`) se abren dentro de un
  // iframe en otro modal: ahí no debe verse NADA del shell (ni barra lateral
  // ni topbar); dos niveles de navegación dentro de un modal confunden. El
  // resto de rutas, incluidos todos los formularios, llevan el shell.
  const esVersionHistorica = !!searchParams.get('version');
  return <AppShell sinShell={esVersionHistorica}>{children}</AppShell>;
}

/**
 * La app de un espacio: un solo shell para todos los programas, también los nuevos
 * (Fase 3). Debajo cuelga una carpeta por módulo, con el nombre de su
 * ruta_base.
 */
export default function EspacioAppLayout({ children }: { children: React.ReactNode }) {
  // `useSearchParams()` necesita un Suspense POR ENCIMA, o `next build` rompe
  // el pre-render. El fallback no pinta el shell a propósito: en el HTML
  // estático aún no se sabe si la URL trae `?version=`, y adivinar que no
  // haría parpadear el shell dentro del iframe de "Ver versión".
  return (
    <Suspense fallback={<div className="min-h-screen w-full" />}>
      <ShellSegunUrl>{children}</ShellSegunUrl>
    </Suspense>
  );
}
