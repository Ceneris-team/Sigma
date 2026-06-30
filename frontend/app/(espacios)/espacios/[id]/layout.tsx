'use client';

import { useParams } from 'next/navigation';
import { EspacioSidebar } from '@/components/espacios/panel/EspacioSidebar';
import { EspacioContext } from '@/modules/espacios/EspacioContext';
import { useEspacio } from '@/modules/espacios/hooks';

export default function EspacioLayout({ children }: { children: React.ReactNode }) {
  const params = useParams<{ id: string }>();
  const { espacio, loading, recargar, actualizar } = useEspacio(params.id);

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

  return (
    <EspacioContext.Provider value={{ espacio, recargar, actualizar }}>
      <div className="min-h-screen flex">
        <EspacioSidebar espacio={espacio} />
        <main className="flex-1 ml-[280px] p-6 md:p-8 overflow-y-auto">{children}</main>
      </div>
    </EspacioContext.Provider>
  );
}
