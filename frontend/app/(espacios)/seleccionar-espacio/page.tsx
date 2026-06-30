'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { IconLogout, IconMoon, IconSun } from '@tabler/icons-react';
import { CreateEspacioModal } from '@/components/espacios/selector/CreateEspacioModal';
import { ProjectCarousel } from '@/components/espacios/selector/ProjectCarousel';
import { TransitionOverlay } from '@/components/espacios/selector/TransitionOverlay';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { useEspacios } from '@/modules/espacios/hooks';
import { useLuminaTheme } from '@/modules/espacios/useLuminaTheme';
import type { Espacio } from '@/modules/espacios/types';

const TRANSITION_MS = 600;

export default function SeleccionarEspacioPage() {
  const router = useRouter();
  const { usuario, logout } = useAuth();
  const { espacios, loading, crear } = useEspacios();
  const [modalOpen, setModalOpen] = useState(false);
  const [navegando, setNavegando] = useState(false);
  const { modoClaro, toggle: toggleModoClaro } = useLuminaTheme();

  function handleSelect(espacio: Espacio) {
    setNavegando(true);
    setTimeout(() => {
      router.push(`/espacios/${espacio.id}`);
    }, TRANSITION_MS);
  }

  return (
    <div className="page-fade-in h-screen w-screen flex flex-col overflow-hidden">
      <TransitionOverlay visible={navegando} />

      <header className="fixed top-0 left-0 w-full h-16 flex justify-between items-center px-6 bg-[var(--lg-surface)]/50 backdrop-blur-xl border-b border-white/5 z-50">
        <span className="logo-enter font-bold text-2xl text-[var(--lg-primary)] tracking-tight">
          Monolith System
        </span>
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2 bg-[var(--lg-secondary-container)]/20 border border-[var(--lg-secondary)]/30 px-3 py-1 rounded-full shadow-[0_0_15px_rgba(232,179,255,0.2)]">
            <span className="material-symbols-outlined text-[var(--lg-secondary)]" style={{ fontSize: 16 }}>
              diamond
            </span>
            <span className="text-xs font-semibold text-[var(--lg-secondary)] uppercase tracking-widest">
              Owner Role
            </span>
          </div>
          <div className="w-10 h-10 rounded-full overflow-hidden border border-white/10 flex items-center justify-center bg-[var(--lg-surface-container-highest)] text-[var(--lg-on-surface)] text-sm font-bold">
            {usuario?.nombres?.[0]?.toUpperCase() ?? 'U'}
          </div>
          <button
            onClick={toggleModoClaro}
            className="flex items-center gap-2 text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-primary)] transition-colors"
            aria-label={modoClaro ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro'}
          >
            {modoClaro ? <IconMoon size={20} /> : <IconSun size={20} />}
          </button>
          <button
            onClick={() => void logout()}
            className="flex items-center gap-2 text-[var(--lg-on-surface-variant)] hover:text-red-400 transition-colors"
            aria-label="Cerrar sesión"
          >
            <IconLogout size={20} />
          </button>
        </div>
      </header>

      <main className="flex-1 w-full h-full relative flex items-center justify-center overflow-hidden pt-16">
        <div className="blob-enter absolute top-1/4 left-1/4 w-96 h-96 bg-[var(--lg-primary-container)]/10 rounded-full blur-[120px] pointer-events-none" />
        <div className="blob-enter absolute bottom-1/4 right-1/4 w-96 h-96 bg-[var(--lg-secondary-container)]/10 rounded-full blur-[120px] pointer-events-none" />

        <div className="text-3xl font-semibold absolute top-24 text-center w-full z-10 text-[var(--lg-on-surface)]">
          Seleccionar Proyecto
        </div>

        {!loading && <ProjectCarousel espacios={espacios} onSelect={handleSelect} />}
      </main>

      <button
        className="fixed bottom-12 right-12 z-[200] w-16 h-16 rounded-full bg-[var(--lg-primary)] text-[var(--lg-on-primary)] flex items-center justify-center shadow-[0_0_25px_rgba(0,245,255,0.4)] hover:scale-110 hover:shadow-[0_0_35px_rgba(0,245,255,0.6)] transition-all duration-300 group"
        onClick={() => setModalOpen(true)}
      >
        <span className="material-symbols-outlined text-3xl group-hover:rotate-90 transition-transform duration-300">
          add
        </span>
        <span className="absolute right-20 bg-[var(--lg-surface-container-highest)] text-[var(--lg-on-surface)] px-4 py-2 rounded-lg text-xs whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-200 border border-white/10">
          Crear nuevo proyecto
        </span>
      </button>

      <CreateEspacioModal open={modalOpen} onClose={() => setModalOpen(false)} onCreate={crear} />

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
