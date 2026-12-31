'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  IconX,
  IconLoader2,
  IconChevronLeft,
  IconChevronRight,
  IconDownload,
  IconFilter,
  IconCalendar,
} from '@tabler/icons-react';
import { equiposService } from '@/modules/equipos/equipos.service';
import type { HistorialUsoRow, HistorialUsosResponse } from '@/modules/equipos/equipos.service';

function formatFecha(fecha: string) {
  return new Date(fecha + 'T00:00:00').toLocaleDateString('es-PE', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

interface HistorialUsosModalProps {
  equipoId: string;
  onClose: () => void;
}

export function HistorialUsosModal({ equipoId, onClose }: HistorialUsosModalProps) {
  const [data, setData] = useState<HistorialUsosResponse>({ data: [], total: 0, page: 1, limit: 10, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [limit] = useState(10);
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [proyecto, setProyecto] = useState('');
  const [observacionActiva, setObservacionActiva] = useState<HistorialUsoRow | null>(null);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const res = await equiposService.getHistorialUsos(equipoId, {
        page,
        limit,
        desde: desde || undefined,
        hasta: hasta || undefined,
        proyecto: proyecto || undefined,
      });
      setData(res);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [equipoId, page, limit, desde, hasta, proyecto]);

  useEffect(() => {
    void Promise.resolve().then(() => cargar());
  }, [cargar]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/30 dark:bg-black/50" onClick={onClose} />
      <div className="relative bg-white dark:bg-project-panel rounded-2xl shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col m-4">
        {/* Cabecera */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-black/[0.07] dark:border-white/[0.07]">
          <h2 className="text-[15px] font-semibold text-gray-800 dark:text-project-label">
            Historial de usos
          </h2>
          <button onClick={onClose} className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors">
            <IconX size={15} />
          </button>
        </div>

        {/* Filtros */}
        <div className="px-6 py-3 border-b border-black/[0.05] dark:border-white/[0.05] flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-[11px] text-gray-500 dark:text-project-muted">
            <IconFilter size={12} />
            Filtros:
          </div>
          <div className="flex items-center gap-2">
            <IconCalendar size={12} className="text-gray-400 dark:text-project-muted" />
            <input
              type="date"
              value={desde}
              onChange={(e) => setDesde(e.target.value)}
              className="text-[11px] px-2 py-1 rounded border border-black/[0.1] dark:border-white/[0.1] bg-transparent dark:text-project-label"
            />
            <span className="text-[11px] text-gray-400">a</span>
            <input
              type="date"
              value={hasta}
              onChange={(e) => setHasta(e.target.value)}
              className="text-[11px] px-2 py-1 rounded border border-black/[0.1] dark:border-white/[0.1] bg-transparent dark:text-project-label"
            />
          </div>
          <input
            type="text"
            placeholder="Buscar proyecto..."
            value={proyecto}
            onChange={(e) => setProyecto(e.target.value)}
            className="text-[11px] px-2 py-1 rounded border border-black/[0.1] dark:border-white/[0.1] bg-transparent dark:text-project-label w-40"
          />
          <button
            onClick={() => { setPage(1); cargar(); }}
            className="text-[11px] px-2.5 py-1 rounded bg-project text-on-project hover:bg-project-hover transition-colors"
          >
            Aplicar
          </button>
          <button
            className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium border border-gray-200 dark:border-white/[0.1] text-gray-500 dark:text-project-muted hover:bg-gray-50 dark:hover:bg-white/[0.04] transition-colors ml-auto opacity-50 cursor-not-allowed"
            disabled
            title="Exportación programada para segunda iteración"
          >
            <IconDownload size={12} /> Exportar Excel
          </button>
        </div>

        {/* Tabla */}
        <div className="flex-1 overflow-auto px-6 py-3">
          {loading ? (
            <div className="flex items-center justify-center h-40 text-gray-400 dark:text-project-muted">
              <IconLoader2 size={18} className="animate-spin mr-2" />
              <span className="text-[12px]">Cargando...</span>
            </div>
          ) : data.data.length === 0 ? (
            <p className="text-[12px] text-gray-400 dark:text-project-muted text-center py-10">
              Sin registros de uso.
            </p>
          ) : (
            <table className="w-full text-[11.5px]">
              <thead>
                <tr className="border-b border-black/[0.06] dark:border-white/[0.06]">
                  {['Responsable', 'Proyecto', 'Fecha asignación', 'Fecha devolución', 'Observación'].map((h) => (
                    <th key={h} className="text-left px-2 py-2 font-medium text-gray-400 dark:text-project-muted uppercase tracking-wide text-[10px]">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.data.map((row: HistorialUsoRow) => {
                  const tieneObs = !!row.observacionDevolucion;
                  return (
                    <tr
                      key={row.id}
                      onClick={() => tieneObs ? setObservacionActiva(row) : undefined}
                      className={`
                        border-b border-black/[0.04] dark:border-white/[0.04] last:border-0
                        ${tieneObs ? 'bg-amber-50 dark:bg-amber-950/15 cursor-pointer hover:bg-amber-100 dark:hover:bg-amber-950/25' : 'hover:bg-gray-50 dark:hover:bg-white/[0.02]'}
                        transition-colors
                      `}
                    >
                      <td className="px-2 py-2.5 text-gray-700 dark:text-project-muted">{row.responsableNombre}</td>
                      <td className="px-2 py-2.5">
                        <p className="text-gray-700 dark:text-project-muted">{row.proyectoNombre}</p>
                        <p className="text-[10px] text-gray-400 dark:text-project-muted">{row.clienteNombre} · {row.sedeMineraNombre}</p>
                      </td>
                      <td className="px-2 py-2.5 text-gray-500 dark:text-project-muted whitespace-nowrap">{formatFecha(row.fechaAsignacion)}</td>
                      <td className="px-2 py-2.5 text-gray-500 dark:text-project-muted whitespace-nowrap">
                        {row.fechaDevolucion ? formatFecha(row.fechaDevolucion) : <span className="text-green-600 dark:text-green-400 font-medium">En uso</span>}
                      </td>
                      <td className="px-2 py-2.5">
                        {tieneObs ? (
                          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                            Ver
                          </span>
                        ) : (
                          <span className="text-gray-300 dark:text-project-muted">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Paginación */}
        {data.totalPages > 1 && (
          <div className="flex items-center justify-between px-6 py-3 border-t border-black/[0.05] dark:border-white/[0.05]">
            <span className="text-[11px] text-gray-400 dark:text-project-muted">
              Página {data.page} de {data.totalPages} · {data.total} registros
            </span>
            <div className="flex items-center gap-1.5">
              <button
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
                className="w-7 h-7 rounded flex items-center justify-center text-gray-500 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.06] disabled:opacity-30 transition-colors"
              >
                <IconChevronLeft size={14} />
              </button>
              <button
                disabled={page >= data.totalPages}
                onClick={() => setPage(page + 1)}
                className="w-7 h-7 rounded flex items-center justify-center text-gray-500 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.06] disabled:opacity-30 transition-colors"
              >
                <IconChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Panel lateral de observación */}
      {observacionActiva && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/20 dark:bg-black/40" onClick={() => setObservacionActiva(null)} />
          <div className="relative bg-white dark:bg-project-panel rounded-xl shadow-xl w-full max-w-md m-4 p-5 border border-amber-200 dark:border-amber-800/40">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[13px] font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                Observación de devolución
              </h3>
              <button onClick={() => setObservacionActiva(null)} className="text-gray-400 dark:text-project-muted hover:text-gray-600">
                <IconX size={14} />
              </button>
            </div>
            <p className="text-[12px] text-gray-600 dark:text-project-muted leading-relaxed whitespace-pre-wrap">
              {observacionActiva.observacionDevolucion}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
