'use client';

import { useParams } from 'next/navigation';
import { EspacioSidebar } from '@/components/espacios/panel/EspacioSidebar';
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
  const { espacio, loading, recargar, actualizar } = useEspacio(params.id);
  const { modoClaro } = useLuminaTheme();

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
        <EspacioSidebar espacio={espacio} />
        <main className="flex-1 ml-[280px] p-8 md:p-12 overflow-y-auto">{children}</main>
      </div>
    </EspacioContext.Provider>
  );
}
