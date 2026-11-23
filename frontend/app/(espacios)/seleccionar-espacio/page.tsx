'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { setProgramaActivo } from '@/lib/programa-activo';
import { rutaPanelEspacio } from '@/lib/rutas-espacio';
import { AppHeader } from '@/components/layout/AppHeader';
import { CreateEspacioModal } from '@/components/espacios/selector/CreateEspacioModal';
import { ProjectCarousel } from '@/components/espacios/selector/ProjectCarousel';
import { TransitionOverlay } from '@/components/espacios/selector/TransitionOverlay';
import { GlassModal } from '@/components/espacios/ui/GlassModal';
import { GlassButton } from '@/components/espacios/ui/GlassButton';
import { esEspacioEliminable } from '@/modules/espacios/api';
import { useEspacios } from '@/modules/espacios/hooks';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import type { CrearEspacioInput, Espacio } from '@/modules/espacios/types';

const TRANSITION_MS = 600;

export default function SeleccionarEspacioPage() {
  const router = useRouter();
  const { espacios, loading, error, crear, eliminar, recargar } = useEspacios();
  const { logout } = useAuth();
  const [modalOpen, setModalOpen] = useState(false);
  const [exitModalOpen, setExitModalOpen] = useState(false);
  const [navegando, setNavegando] = useState(false);
  // Demo pendiente de confirmar su eliminación (los programas reales nunca llegan aquí).
  const [demoAEliminar, setDemoAEliminar] = useState<Espacio | null>(null);
  const [eliminando, setEliminando] = useState(false);
  const [errorEliminar, setErrorEliminar] = useState<string | null>(null);

  // En el selector no hay espacio activo: el owner vuelve a ver la plataforma
  // compartida hasta que entre a otro espacio.
  useEffect(() => {
    setProgramaActivo(null);
  }, []);

  function handleSelect(espacio: Espacio) {
    setNavegando(true);
    setTimeout(() => {
      router.push(rutaPanelEspacio(espacio.id));
    }, TRANSITION_MS);
  }

  // Al crear un proyecto se entra directo a su configuración, sin volver a
  // mostrar el selector detrás del modal.
  async function handleCrear(input: CrearEspacioInput) {
    const nuevo = await crear(input);
    setNavegando(true);
    router.push(rutaPanelEspacio(nuevo.id, 'configuracion'));
    return nuevo;
  }

  function pedirEliminar(espacio: Espacio) {
    if (!esEspacioEliminable(espacio)) return;
    setErrorEliminar(null);
    setDemoAEliminar(espacio);
  }

  function cerrarEliminar() {
    if (eliminando) return;
    setDemoAEliminar(null);
    setErrorEliminar(null);
  }

  async function confirmarEliminar() {
    if (!demoAEliminar) return;
    setEliminando(true);
    setErrorEliminar(null);
    try {
      await eliminar(demoAEliminar.id);
      setDemoAEliminar(null);
    } catch (err) {
      setErrorEliminar(err instanceof Error ? err.message : 'No se pudo eliminar el espacio.');
    } finally {
      setEliminando(false);
    }
  }

  return (
    <div className="page-fade-in h-screen w-screen flex flex-col overflow-hidden">
      <TransitionOverlay visible={navegando} />

      <AppHeader onSalirDelProyecto={() => setExitModalOpen(true)} />

      <main className="flex-1 w-full h-full relative flex items-center justify-center overflow-hidden pt-16">
        <div className="blob-enter absolute top-1/4 left-1/4 w-96 h-96 bg-[var(--lg-primary-container)]/10 rounded-full blur-[120px] pointer-events-none" />
        <div className="blob-enter absolute bottom-1/4 right-1/4 w-96 h-96 bg-[var(--lg-secondary-container)]/10 rounded-full blur-[120px] pointer-events-none" />

        {!modalOpen && !navegando && (
          <div className="text-3xl font-semibold absolute top-24 text-center w-full z-10 text-[var(--lg-on-surface)]">
            Seleccionar Proyecto
          </div>
        )}

        {!loading && error && !modalOpen && !navegando && (
          <div role="alert" className="relative z-10 max-w-md px-6 text-center text-[var(--lg-on-surface)]">
            <p className="font-medium">No se pudieron cargar los proyectos.</p>
            <p className="mt-2 text-sm text-[var(--lg-on-surface-variant)]">Comprueba la conexión con el servidor y vuelve a intentar.</p>
            <button type="button" onClick={() => void recargar()}
              className="mt-4 rounded-lg border border-[var(--lg-outline-variant)] px-4 py-2 text-sm">
              Reintentar
            </button>
          </div>
        )}

        {!loading && !error && !modalOpen && !navegando && (
          <ProjectCarousel espacios={espacios} onSelect={handleSelect} onDelete={pedirEliminar} />
        )}
      </main>

      {/* HU-46: panel de Ceneris con todas las organizaciones. Al selector solo llega el owner. */}
      {!modalOpen && !navegando && (
        <Link
          href="/organizaciones"
          className="fixed bottom-12 left-12 z-[200] flex items-center gap-2 rounded-full border border-[var(--lg-outline-variant)] bg-[var(--lg-surface-container-highest)]/80 backdrop-blur px-5 py-3 text-sm text-[var(--lg-on-surface)] hover:border-[var(--lg-primary)] hover:text-[var(--lg-primary)] transition-colors"
        >
          <span className="material-symbols-outlined" style={{ fontSize: 20 }}>domain</span>
          Organizaciones
        </Link>
      )}

      <button
        className="fixed bottom-12 right-12 z-[200] w-16 h-16 rounded-full bg-[var(--lg-primary)] text-[var(--lg-on-primary)] flex items-center justify-center shadow-[0_0_25px_rgba(0,245,255,0.4)] hover:scale-110 hover:shadow-[0_0_35px_rgba(0,245,255,0.6)] transition-all duration-300 group"
        onClick={() => setModalOpen(true)}
      >
        <span className="material-symbols-outlined text-3xl group-hover:rotate-90 transition-transform duration-300">
          add
        </span>
        <span className="absolute right-20 bg-[var(--lg-surface-container-highest)] text-[var(--lg-on-surface)] px-4 py-2 rounded-lg text-xs whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-200 border border-white/10">
          Crear proyecto
        </span>
      </button>

      <CreateEspacioModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreate={handleCrear}
        espacios={espacios}
      />

      <GlassModal open={exitModalOpen} onClose={() => setExitModalOpen(false)} title="Salir del panel de proyectos">
        <p className="text-sm text-[var(--lg-on-surface-variant)] mb-8">
          Vas a salir del <span className="text-[var(--lg-on-surface)] font-medium">panel de proyectos</span> y
          volverás al inicio de sesión.
        </p>
        <div className="flex gap-3">
          <GlassButton variant="danger" type="button" className="flex-1" onClick={logout}>
            Salir del panel
          </GlassButton>
          <GlassButton variant="ghost" type="button" className="flex-1" onClick={() => setExitModalOpen(false)}>
            Cancelar
          </GlassButton>
        </div>
      </GlassModal>

      <GlassModal
        open={demoAEliminar !== null}
        onClose={cerrarEliminar}
        title="Eliminar entorno demo"
      >
        <p className="text-sm text-[var(--lg-on-surface-variant)] mb-3">
          Vas a eliminar el demo{' '}
          <span className="text-[var(--lg-on-surface)] font-medium">{demoAEliminar?.nombre}</span>
          {demoAEliminar?.codigo ? (
            <>
              {' '}
              (<span className="font-mono">{demoAEliminar.codigo}</span>)
            </>
          ) : null}
          .
        </p>
        <p className="text-sm text-[var(--lg-on-surface-variant)] mb-8">
          Se borrarán sus subproyectos, fichas, equipos, catálogos y usuarios. Esta acción no se
          puede deshacer. Los programas reales no se ven afectados.
        </p>
        {errorEliminar && (
          <p className="text-sm text-[var(--lg-error)] mb-6" role="alert">
            {errorEliminar}
          </p>
        )}
        <div className="flex gap-3">
          <GlassButton
            variant="danger"
            type="button"
            className="flex-1"
            disabled={eliminando}
            onClick={() => void confirmarEliminar()}
          >
            {eliminando ? 'Eliminando…' : 'Eliminar'}
          </GlassButton>
          <GlassButton
            variant="ghost"
            type="button"
            className="flex-1"
            disabled={eliminando}
            onClick={cerrarEliminar}
          >
            Cancelar
          </GlassButton>
        </div>
      </GlassModal>

      <style jsx>{`
        .page-fade-in {
          animation: pageFadeIn 0.5s cubic-bezier(0.4, 0, 0.2, 1) both;
        }
        @keyframes pageFadeIn {
          0% { opacity: 0; }
          100% { opacity: 1; }
        }
        .blob-enter {
          animation: blobEnter 0.6s ease-in-out both;
        }
        @keyframes blobEnter {
          0% { opacity: 0; transform: scale(0.94); }
          100% { opacity: 1; transform: scale(1); }
        }
        .logo-enter {
          animation: logoEnter 0.35s ease-out 0.18s both;
        }
        @keyframes logoEnter {
          0% { opacity: 0; transform: translateY(-10px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        @media (prefers-reduced-motion: reduce) {
          .page-fade-in, .blob-enter, .logo-enter {
            animation: none;
          }
        }
      `}</style>
    </div>
  );
}
