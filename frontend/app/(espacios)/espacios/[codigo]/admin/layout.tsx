'use client';

import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { rutaInicioParaUsuario, useAuth } from '@/modules/auth/hooks/useAuth';
import { ROL_OWNER } from '@/modules/auth/monitorista-access';
import { AppHeader } from '@/components/layout/AppHeader';
import { EspacioSidebar } from '@/components/espacios/panel/EspacioSidebar';
import { ExitEspacioModal } from '@/components/espacios/panel/ExitEspacioModal';
import { EspacioContext } from '@/modules/espacios/EspacioContext';
import { useEspacio } from '@/modules/espacios/hooks';
import { useTheme } from '@/modules/theme/ThemeContext';
import { variablesAcento } from '@/modules/theme/acento';

export default function EspacioLayout({ children }: { children: React.ReactNode }) {
  const params = useParams<{ codigo: string }>();
  const router = useRouter();
  const { espacio, loading, recargar, actualizar, cambiarModulo } = useEspacio(decodeURIComponent(params.codigo));
  const { theme } = useTheme();
  const { usuario } = useAuth();
  // El owner sale al selector; un administrador, que solo configura su
  // proyecto, vuelve a su dashboard (ver modules/auth/acceso-espacios).
  const rutaSalida = usuario?.rol?.nombre === ROL_OWNER ? '/seleccionar-espacio' : rutaInicioParaUsuario(usuario);
  const [preview, setPreview] = useState<string | null>(null);
  const [exitModalOpen, setExitModalOpen] = useState(false);

  // El espacio activo (X-Programa) y el token con el rol de este espacio los
  // alinea el layout de /espacios/[codigo] con la URL (useProgramaDeUrl).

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

  // Acento del espacio: su color_rgb (lo elige el owner), en los dos modos.
  const accentStyle = variablesAcento(preview ?? espacio.colorRgb, theme === 'light');

  return (
    <EspacioContext.Provider value={{ espacio, recargar, actualizar, cambiarModulo }}>
      <div className="lg-admin" style={accentStyle}>
        <AppHeader onPreview={setPreview} onSalirDelProyecto={() => setExitModalOpen(true)} />
        <EspacioSidebar espacio={espacio} onSalir={() => setExitModalOpen(true)} />
        <main className="lg-content">
          {children}
        </main>
      </div>

      <ExitEspacioModal
        open={exitModalOpen}
        onClose={() => setExitModalOpen(false)}
        nombreEspacio={espacio.nombre}
        onConfirm={() => router.push(rutaSalida)}
      />
    </EspacioContext.Provider>
  );
}
