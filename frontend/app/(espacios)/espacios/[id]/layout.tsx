'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { setProgramaActivo } from '@/lib/programa-activo';
import { AppHeader } from '@/components/layout/AppHeader';
import { EspacioSidebar } from '@/components/espacios/panel/EspacioSidebar';
import { ExitEspacioModal } from '@/components/espacios/panel/ExitEspacioModal';
import { EspacioContext } from '@/modules/espacios/EspacioContext';
import { useEspacio } from '@/modules/espacios/hooks';
import { useLuminaTheme } from '@/modules/espacios/useLuminaTheme';

// Acento primario por espacio en modo claro (sobreescribe el morado por
// defecto de .lumina-light). Cerro Verde usa ámbar/dorado en vez de morado;
// el resto de espacios futuros cae en el morado por defecto.
const LIGHT_ACCENTS: Record<string, Record<string, string>> = {
  'cerro-verde': {
    '--lg-primary': '#d97706',
    '--lg-on-primary': '#ffffff',
    '--lg-primary-container': '#fef3c7',
    '--lg-on-primary-container': '#78350f',
    '--lg-primary-fixed': '#fef3c7',
    '--lg-primary-fixed-dim': '#d97706',
  },
};

export default function EspacioLayout({ children }: { children: React.ReactNode }) {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { espacio, loading, recargar, actualizar } = useEspacio(params.id);
  const { modoClaro } = useLuminaTheme();
  const [exitModalOpen, setExitModalOpen] = useState(false);

  // Espacio activo: desde aquí toda petición al API lleva `X-Programa`, así
  // el panel (subproyectos, usuarios, resumen) y el sitio operativo al que se
  // entre después ven la isla de este espacio (clave para los demos).
  useEffect(() => {
    if (!espacio) return;
    setProgramaActivo(
      espacio.programaCodigo
        ? {
            codigo: espacio.programaCodigo,
            nombre: espacio.nombre,
            esDemo: espacio.esDemo ?? false,
            plantillaCodigo: espacio.plantillaCodigo ?? null,
          }
        : null,
    );
  }, [espacio]);

  if (loading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center text-[var(--lg-on-surface-variant)]">
        Cargando espacio…
      </div>
    );
  }

  if (!espacio) {
    return (
      <div className="h-screen w-screen flex items-center justify-center text-[var(--lg-on-surface-variant)]">
        Espacio no encontrado.
      </div>
    );
  }

  const accentStyle = modoClaro ? (LIGHT_ACCENTS[espacio.id] as React.CSSProperties) : undefined;

  return (
    <EspacioContext.Provider value={{ espacio, recargar, actualizar }}>
      <div className="min-h-screen flex" style={accentStyle}>
        <AppHeader onSalirDelProyecto={() => setExitModalOpen(true)} />
        <EspacioSidebar espacio={espacio} />
        <main className="flex-1 ml-[280px] pt-24 md:pt-28 pl-12 pr-8 md:pl-20 md:pr-12 pb-8 md:pb-12 overflow-y-auto">
          {children}
        </main>
      </div>

      <ExitEspacioModal
        open={exitModalOpen}
        onClose={() => setExitModalOpen(false)}
        nombreEspacio={espacio.nombre}
        onConfirm={() => router.push('/seleccionar-espacio')}
      />
    </EspacioContext.Provider>
  );
}
