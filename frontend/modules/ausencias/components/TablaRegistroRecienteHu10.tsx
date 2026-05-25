'use client';

import { useState } from 'react';
import { IconCloudUpload, IconFileTypePdf, IconHistory, IconLoader2 } from '@tabler/icons-react';
import type { RegistroAusenciaHu10Item } from '../ausencias.types';
import { HistorialFaltasHu10Modal } from './HistorialFaltasHu10Modal';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

function formatFecha(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function formatProyectos(proyectos: Array<{ codigo: string; nombre: string }>): string {
  if (proyectos.length === 0) return '—';
  return proyectos.map((p) => p.nombre || p.codigo).join(' · ');
}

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

interface TablaRegistroRecienteHu10Props {
  filas: RegistroAusenciaHu10Item[];
  loading: boolean;
}

export function TablaRegistroRecienteHu10({
  filas,
  loading,
}: TablaRegistroRecienteHu10Props) {
  const [historialAbierto, setHistorialAbierto] = useState<{
    personalId: string;
    monitoristaNombre: string;
  } | null>(null);

  return (
    <>
      <section className="w-full rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#0e1c2f]">
        <h3 className="mb-3 text-[13px] font-semibold text-slate-800 dark:text-[#8ab4cc]">
          Registro reciente (HU-10)
        </h3>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-slate-400">
            <IconLoader2 size={18} className="animate-spin" />
            <span className="text-[12px]">Cargando registros…</span>
          </div>
        ) : filas.length === 0 ? (
          <p className="py-8 text-center text-[12px] text-slate-400 dark:text-[#5a7a94]">
            No hay ausencias registradas. Las sincronizadas desde RRHH aparecerán
            aquí automáticamente.
          </p>
        ) : (
          <table className="w-full table-fixed border-collapse text-left text-[12px]">
            <colgroup>
              <col className="w-[22%]" />
              <col className="w-[26%]" />
              <col className="w-[6%]" />
              <col className="w-[14%]" />
              <col className="w-[14%]" />
              <col className="w-[9%]" />
              <col className="w-[9%]" />
            </colgroup>
            <thead>
              <tr className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400 dark:border-white/[0.06] dark:text-[#5a7a94]">
                <th className="pb-2 pr-2 font-medium">Monitorista</th>
                <th className="pb-2 pr-2 font-medium">Proyecto</th>
                <th className="pb-2 pr-2 text-center font-medium">Faltas</th>
                <th className="pb-2 pr-2 font-medium">Tipo</th>
                <th className="pb-2 pr-2 font-medium">Estado</th>
                <th className="pb-2 pr-2 font-medium">Impacto</th>
                <th className="pb-2 font-medium">Evidencia</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr
                  key={f.personalId}
                  className="border-b border-slate-50 align-top last:border-0 dark:border-white/[0.04]"
                >
                  <td className="py-2.5 pr-2">
                    <div className="flex min-w-0 items-start gap-1.5">
                      {f.fuente === 'sync_rrhh' && (
                        <IconCloudUpload
                          size={14}
                          className="mt-0.5 shrink-0 text-indigo-500"
                          title="Sincronizado desde RRHH"
                          aria-label="Sync RRHH"
                        />
                      )}
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() =>
                            setHistorialAbierto({
                              personalId: f.personalId,
                              monitoristaNombre: f.monitoristaNombre,
                            })
                          }
                          className="group flex max-w-full items-center gap-1 text-left font-medium text-[#185FA5] hover:underline dark:text-[#6eb3f7]"
                          title="Ver historial de faltas"
                        >
                          <span className="break-words">{f.monitoristaNombre}</span>
                          <IconHistory
                            size={13}
                            className="shrink-0 opacity-0 transition-opacity group-hover:opacity-100"
                          />
                        </button>
                        <p className="mt-0.5 break-words text-[10px] text-slate-400">
                          {formatFecha(f.fechaInicio)} – {formatFecha(f.fechaFin)}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td
                    className="py-2.5 pr-2 text-[11px] text-slate-600 dark:text-[#7a9ab5]"
                    title={formatProyectos(f.proyectos)}
                  >
                    <span className="break-words leading-snug">
                      {formatProyectos(f.proyectos)}
                    </span>
                  </td>
                  <td className="py-2.5 pr-2 text-center">
                    <span
                      className={`inline-flex min-w-[1.5rem] justify-center rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                        f.faltasAcumuladas > 1
                          ? 'bg-orange-100 text-orange-800 dark:bg-orange-950/50 dark:text-orange-300'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                      title="Faltas acumuladas"
                    >
                      {f.faltasAcumuladas}
                    </span>
                  </td>
                  <td className="py-2.5 pr-2">
                    <span
                      className={`inline-block max-w-full break-words rounded-full px-2 py-0.5 text-[10px] font-semibold leading-tight ${
                        BADGE_TIPO[f.tipo] ??
                        'bg-slate-100 text-slate-600 dark:bg-slate-800'
                      }`}
                    >
                      {f.tipoLabel}
                    </span>
                  </td>
                  <td className="break-words py-2.5 pr-2 text-slate-600 dark:text-[#7a9ab5]">
                    {f.estadoLabel}
                  </td>
                  <td className="py-2.5 pr-2">
                    <span
                      className={
                        f.impacto === 'ALTA'
                          ? 'font-semibold text-red-600 dark:text-red-400'
                          : 'text-slate-500 dark:text-[#5a7a94]'
                      }
                    >
                      {f.impacto}
                    </span>
                  </td>
                  <td className="py-2.5">
                    {f.documentoRespaldoUrl ? (
                      <a
                        href={`${API_URL}${f.documentoRespaldoUrl}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 whitespace-nowrap text-[#185FA5] hover:underline"
                      >
                        <IconFileTypePdf size={14} className="shrink-0" />
                        Ver
                      </a>
                    ) : (
                      <span className="text-slate-300 dark:text-[#3d5a72]">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {historialAbierto && (
        <HistorialFaltasHu10Modal
          personalId={historialAbierto.personalId}
          monitoristaNombre={historialAbierto.monitoristaNombre}
          onClose={() => setHistorialAbierto(null)}
        />
      )}
    </>
  );
}
