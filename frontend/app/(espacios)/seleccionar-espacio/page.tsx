'use client';

import Image from 'next/image';
import Link from 'next/link';
import { IconLogout, IconPlus } from '@tabler/icons-react';
import styles from '@/components/espacios/selector/Projects.module.css';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { setProgramaActivo } from '@/lib/programa-activo';
import { rutaPanelEspacio } from '@/lib/rutas-espacio';
import { CreateEspacioModal } from '@/components/espacios/selector/CreateEspacioModal';
import { ProjectGrid } from '@/components/espacios/selector/ProjectGrid';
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
  const { usuario, logout } = useAuth();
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

  const admin = usuario?.rol.nombre === 'owner';
  const initials = admin ? 'AD' : [usuario?.nombres[0], usuario?.apellidos[0]].join('').toUpperCase();

  return (
    <div className={styles.projects}>
      <TransitionOverlay visible={navegando} />
      <header className={styles.header}>
        <nav className={styles.container} aria-label="Principal">
          <Image src="/images/sigma-logo.png" alt="Sigma" width={96} height={54} priority />
          <div className={styles.tabs}>
            <Link href="/seleccionar-espacio" aria-current="page">Proyectos</Link>
            <Link href="/organizaciones">Organizaciones</Link>
          </div>
          <div className={styles.account}>
            <span className={styles.avatar}>{initials}</span>
            <span>{admin ? 'Administrador' : usuario?.rol.etiqueta}</span>
            <button type="button" aria-label="Cerrar sesión" title="Cerrar sesión" onClick={() => setExitModalOpen(true)}>
              <IconLogout size={20} aria-hidden="true" />
            </button>
          </div>
        </nav>
      </header>

      <main className={styles.container}>
        <div className={styles.heading}>
          <div>
            <h1>Proyectos</h1>
            <p>Selecciona un proyecto para empezar.</p>
          </div>
          <button type="button" onClick={() => setModalOpen(true)} className={styles.create}>
            <IconPlus size={20} aria-hidden="true" /> Crear proyecto
          </button>
        </div>

        {loading && <p role="status">Cargando proyectos…</p>}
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

        {!loading && !error && (
          <ProjectGrid espacios={espacios} onSelect={handleSelect} onDelete={pedirEliminar} />
        )}
      </main>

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
