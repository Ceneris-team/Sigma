'use client';

import { useEffect, useState } from 'react';
import { IconCloudUpload, IconLoader2, IconX } from '@tabler/icons-react';
import { ausenciasService } from '../ausencias.service';
import type { HistorialFaltasHu10Response } from '../ausencias.types';

const BADGE_TIPO: Record<string, string> = {
  permiso:
    'bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300',
  vacaciones:
    'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
  enfermedad:
    'bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-300',
  emergencia:
    'bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300',
};

function formatFecha(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

interface HistorialFaltasHu10ModalProps {
  personalId: string;
  monitoristaNombre: string;
  onClose: () => void;
}

export function HistorialFaltasHu10Modal({
  personalId,
  monitoristaNombre,
  onClose,
}: HistorialFaltasHu10ModalProps) {
  const [data, setData] = useState<HistorialFaltasHu10Response | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await ausenciasService.getHistorialFaltasHu10(personalId);
        if (!cancelled) setData(res);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'No se pudo cargar el historial.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [personalId]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  const titulo = data?.monitoristaNombre ?? monitoristaNombre;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/30 dark:bg-black/50 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden
      />
      <div
        className="relative flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200/80 bg-white shadow-2xl dark:border-white/[0.08] dark:bg-[#0e1c2f]"
        role="dialog"
        aria-labelledby="historial-faltas-titulo"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-white/[0.06]">
          <div>
            <h2
              id="historial-faltas-titulo"
              className="text-[15px] font-semibold text-slate-800 dark:text-[#8ab4cc]"
            >
              Historial de faltas
            </h2>
            <p className="mt-0.5 text-[12px] text-slate-500 dark:text-[#5a7a94]">
              {titulo}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            aria-label="Cerrar"
          >
            <IconX size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-slate-400">
              <IconLoader2 size={18} className="animate-spin" />
              <span className="text-[12px]">Cargando historial…</span>
            </div>
          ) : error ? (
            <p className="py-8 text-center text-[12px] text-red-600 dark:text-red-400">
              {error}
            </p>
          ) : !data?.faltas.length ? (
            <p className="py-8 text-center text-[12px] text-slate-400 dark:text-[#5a7a94]">
              No hay faltas registradas para este monitorista.
            </p>
          ) : (
            <ul className="space-y-3">
              {data.faltas.map((f) => (
                <li
                  key={f.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/80 p-3 dark:border-white/[0.06] dark:bg-white/[0.03]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          BADGE_TIPO[f.tipo] ??
                          'bg-slate-100 text-slate-600 dark:bg-slate-800'
                        }`}
                      >
                        {f.tipoLabel}
                      </span>
                      {f.fuente === 'sync_rrhh' && (
                        <IconCloudUpload
                          size={14}
                          className="text-indigo-500"
                          title="Sync RRHH"
                        />
                      )}
                    </div>
                    <span className="text-[10px] text-slate-500 dark:text-[#5a7a94]">
                      {f.estadoLabel}
                    </span>
                  </div>
                  <p className="mt-2 text-[12px] font-medium text-slate-700 dark:text-[#8ab4cc]">
                    {formatFecha(f.fechaInicio)} – {formatFecha(f.fechaFin)}
                  </p>
                  <p className="mt-2 text-[11px] text-slate-500 dark:text-[#5a7a94]">
                    <span className="font-medium text-slate-600 dark:text-[#7a9ab5]">
                      Proyecto(s):
                    </span>{' '}
                    {f.proyectos.length > 0
                      ? f.proyectos
                          .map((p) => `${p.codigo} — ${p.nombre}`)
                          .join(' · ')
                      : 'Sin proyecto activo en esas fechas'}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
