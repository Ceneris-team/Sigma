'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { setProgramaActivo } from '@/lib/programa-activo';
import { authService } from '@/modules/auth/services/auth.service';
import { rutaInicioParaUsuario, useAuth } from '@/modules/auth/hooks/useAuth';
import { ROL_OWNER } from '@/modules/auth/monitorista-access';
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
  const { espacio, loading, recargar, actualizar, cambiarModulo } = useEspacio(params.id);
  const { modoClaro } = useLuminaTheme();
  const { usuario } = useAuth();
  // El owner sale al selector; un administrador, que solo configura su
  // proyecto, vuelve a su dashboard (ver modules/auth/acceso-espacios).
  const rutaSalida = usuario?.rol?.nombre === ROL_OWNER ? '/seleccionar-espacio' : rutaInicioParaUsuario(usuario);
  const [exitModalOpen, setExitModalOpen] = useState(false);

  // Espacio activo: desde aquí toda petición al API lleva `X-Programa`, así
  // el panel (subproyectos, usuarios, resumen) y el sitio operativo al que se
  // entre después ven la isla de este espacio (clave para los demos).
  //
  // Y además se reemite la sesión con el rol de ESTE espacio (Fase 1, tarea 5):
  // la cabecera decide qué datos se ven, el token con qué permisos. Si falla
  // —el usuario no tiene membresía aquí, o el backend es anterior a la Fase 1—
  // se sigue adelante con la cabecera sola, que es el comportamiento de antes.
  const ultimoProgramaRef = useRef<string | null>(null);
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

    const codigo = espacio.programaCodigo;
    if (!codigo || ultimoProgramaRef.current === codigo) return;
    ultimoProgramaRef.current = codigo;
    void authService.cambiarPrograma(codigo).catch(() => {
      // Sin rol propio en este espacio se sigue con el rol global de siempre.
      ultimoProgramaRef.current = null;
    });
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
    <EspacioContext.Provider value={{ espacio, recargar, actualizar, cambiarModulo }}>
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
        onConfirm={() => router.push(rutaSalida)}
      />
    </EspacioContext.Provider>
  );
}
