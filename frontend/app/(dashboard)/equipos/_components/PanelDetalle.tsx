// frontend/app/(dashboard)/equipos/_components/PanelDetalle.tsx
'use client';

import { useEffect, useState } from 'react';
import {
  IconX,
} from '@tabler/icons-react';

import { SeccionOperatividad } from './SeccionOperatividad';
import type { Equipo } from '../../../../modules/equipos/types';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

function formatFecha(fecha: string) {
  return new Date(fecha + 'T00:00:00').toLocaleDateString('es-PE', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

interface PanelDetalleProps {
  equipo:        Equipo | null;
  onClose:       () => void;
  onActualizado: () => void;
}

export function PanelDetalle({ equipo, onClose, onActualizado }: PanelDetalleProps) {

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  const abierto        = !!equipo;

  return (
    <>
      {/* Overlay */}
      <div
        className={`fixed inset-0 bg-black/20 dark:bg-black/40 z-30 transition-opacity duration-200
          ${abierto ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`}
        onClick={onClose}
      />

      {/* Panel */}
      <div
        className={`fixed top-0 right-0 h-full w-[420px] z-40
          bg-white dark:bg-[#0e1c2f]
          border-l border-black/[0.07] dark:border-white/[0.07]
          shadow-2xl flex flex-col
          transition-transform duration-250 ease-in-out
          ${abierto ? 'translate-x-0' : 'translate-x-full'}`}
      >
        {equipo && (
          <>
            {/* ── Cabecera ── */}
            <div className="flex items-start justify-between px-5 py-4 border-b border-black/[0.07] dark:border-white/[0.07] flex-shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-[10px] font-medium text-gray-400 dark:text-[#3d5a72] bg-gray-50 dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.06] px-2 py-[2px] rounded-full">
                    {equipo.tipo.nombre}
                  </span>
                </div>
                <h2 className="text-[15px] font-semibold text-gray-800 dark:text-[#8ab4cc] truncate">
                  {equipo.numeroSerie}
                </h2>
                {equipo.nombreModelo && (
                  <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
                    {equipo.marca ? `${equipo.marca} · ` : ''}{equipo.nombreModelo}
                  </p>
                )}
              </div>
              <button
                onClick={onClose}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 dark:text-[#3d5a72] hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors flex-shrink-0 ml-3"
              >
                <IconX size={15} />
              </button>
            </div>

            {/* ── Contenido scrolleable ── */}
            <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-5">

              {/* ── Sección operatividad HU-03 ── */}
              <SeccionOperatividad equipo={equipo} onActualizado={onActualizado} />

            </div>
          </>
        )}
      </div>
    </>
  );
}
