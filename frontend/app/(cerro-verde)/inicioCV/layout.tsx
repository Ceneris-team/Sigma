'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/shell/AppShell';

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
  // solo formato con barra lateral + topbar.
  const esVersionHistorica = !!searchParams.get('version');

  return <AppShell sinShell={esVersionHistorica}>{children}</AppShell>;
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
