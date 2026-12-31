// frontend/app/(dashboard)/equipos/_components/PanelDetalle.tsx
'use client';

import { useEffect, useState } from 'react';
import {
  IconX,
  IconLoader2,
  IconHistory,
  IconUser,
  IconBuilding,
  IconCalendar,
  IconNote,
  IconEye,
  IconClockHour4,
} from '@tabler/icons-react';

import { equiposService } from '@/modules/equipos/equipos.service';
import type { UltimoUsoData } from '@/modules/equipos/equipos.service';
import type { Equipo, HistorialEstadoRow } from '@/modules/equipos/types';
import { UBICACION_LABEL, UBICACION_COLOR } from '@/modules/equipos/constants';
import { HistorialUsosModal } from './HistorialUsosModal';
import { DevolucionModal } from './DevolucionModal';

const OPERATIVIDAD_LABEL: Record<string, string> = {
  operativo:          'Operativo',
  inoperativo:        'Inoperativo',
  en_mantenimiento:   'En mantenimiento',
  pendiente_revision: 'Pendiente de revisión',
};

const OPERATIVIDAD_COLOR: Record<string, string> = {
  operativo:          'text-green-700 dark:text-green-400',
  inoperativo:        'text-red-700 dark:text-red-400',
  en_mantenimiento:   'text-amber-700 dark:text-amber-400',
  pendiente_revision: 'text-orange-700 dark:text-orange-400',
};

function formatFechaHora(fecha: string) {
  return new Date(fecha).toLocaleDateString('es-PE', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

function formatFecha(fecha: string) {
  return new Date(fecha + 'T00:00:00').toLocaleDateString('es-PE', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

interface PanelDetalleProps {
  equipo:  Equipo | null;
  onClose: () => void;
}

export function PanelDetalle({ equipo, onClose }: PanelDetalleProps) {
  const [historialEstado, setHistorialEstado] = useState<HistorialEstadoRow[]>([]);
  const [ultimoUso, setUltimoUso]             = useState<UltimoUsoData | null>(null);
  const [cargadoParaId, setCargadoParaId]     = useState<string | null>(null);

  const [mostrarHistorialUsos, setMostrarHistorialUsos] = useState(false);
  const [mostrarDevolucion, setMostrarDevolucion]       = useState(false);

  const equipoId = equipo?.id ?? null;

  useEffect(() => {
    if (!equipoId || cargadoParaId === equipoId) return;

    let activo = true;
    void Promise.all([
      equiposService.getUltimoUso(equipoId),
      equiposService.getHistorialEstado(equipoId),
    ])
      .then(([uso, estado]) => {
        if (!activo) return;
        setUltimoUso(uso);
        setHistorialEstado(estado.data);
        setCargadoParaId(equipoId);
      })
      .catch(console.error);

    return () => { activo = false; };
  }, [equipoId, cargadoParaId]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  const abierto = !!equipo;
  const loading = !!equipoId && cargadoParaId !== equipoId;

  return (
    <>
      {/* Overlay */}
      <div
        className={`fixed inset-0 bg-black/20 dark:bg-black/40 z-30 transition-opacity duration-200 ${abierto ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`}
        onClick={onClose}
      />

      {/* Panel */}
      <div
        className={`fixed top-0 right-0 h-full w-[420px] z-40 bg-white dark:bg-project-panel border-l border-black/[0.07] dark:border-white/[0.07] shadow-2xl flex flex-col transition-transform duration-250 ease-in-out ${abierto ? 'translate-x-0' : 'translate-x-full'}`}
      >
        {equipo && (
          <>
            {/* ── Cabecera ── */}
            <div className="flex items-start justify-between px-5 py-4 border-b border-black/[0.07] dark:border-white/[0.07] flex-shrink-0">
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  <span className="text-[10px] font-medium text-gray-400 dark:text-project-muted bg-gray-50 dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.06] px-2 py-[2px] rounded-full">
                    {equipo.tipo.nombre}
                  </span>
                  <span className={`text-[10px] font-medium px-2 py-[2px] rounded-full ${UBICACION_COLOR[equipo.ubicacion]}`}>
                    {UBICACION_LABEL[equipo.ubicacion]}
                  </span>
                </div>
                <h2 className="text-[15px] font-semibold text-gray-800 dark:text-project-label truncate">
                  {equipo.numeroSerie}
                </h2>
                {equipo.nombreModelo && (
                  <p className="text-[12px] text-gray-400 dark:text-project-muted mt-0.5">
                    {equipo.marca ? `${equipo.marca} · ` : ''}{equipo.nombreModelo}
                  </p>
                )}
              </div>
              <button
                onClick={onClose}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 dark:text-project-muted hover:bg-gray-100 dark:hover:bg-white/[0.06] transition-colors flex-shrink-0 ml-3"
              >
                <IconX size={15} />
              </button>
            </div>

            {/* ── Contenido scrolleable ── */}
            <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-5">

              {/* ── Estado operativo ── */}
              <section>
                <h3 className="text-[11px] font-semibold text-gray-400 dark:text-project-muted uppercase tracking-wider mb-2">
                  Estado operativo
                </h3>
                <span className={`text-[13px] font-semibold ${OPERATIVIDAD_COLOR[equipo.estadoOperatividad] ?? 'text-gray-600 dark:text-project-muted'}`}>
                  {OPERATIVIDAD_LABEL[equipo.estadoOperatividad] ?? equipo.estadoOperatividad}
                </span>
              </section>

              {/* ── Último uso ── */}
              <section>
                <h3 className="text-[11px] font-semibold text-gray-400 dark:text-project-muted uppercase tracking-wider mb-3 flex items-center gap-1.5">
                  <IconUser size={12} />
                  Último uso
                </h3>

                {loading ? (
                  <div className="flex items-center justify-center h-16 text-gray-400 dark:text-project-muted">
                    <IconLoader2 size={16} className="animate-spin mr-2" />
                    <span className="text-[12px]">Cargando...</span>
                  </div>
                ) : !ultimoUso || ultimoUso.mensaje ? (
                  <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.07] bg-gray-50 dark:bg-white/[0.02] p-4">
                    <p className="text-[12px] text-gray-400 dark:text-project-muted">
                      {ultimoUso?.mensaje ?? 'Sin uso previo registrado'}
                    </p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.07] bg-gray-50 dark:bg-white/[0.02] p-4 space-y-2.5">
                    <div className="flex items-start gap-2">
                      <IconUser size={13} className="text-gray-400 dark:text-project-muted mt-0.5 flex-shrink-0" />
                      <div>
                        <p className="text-[11px] text-gray-400 dark:text-project-muted">Responsable</p>
                        <p className="text-[12px] font-medium text-gray-700 dark:text-project-muted">{ultimoUso.responsableNombre}</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <IconBuilding size={13} className="text-gray-400 dark:text-project-muted mt-0.5 flex-shrink-0" />
                      <div>
                        <p className="text-[11px] text-gray-400 dark:text-project-muted">Proyecto / Cliente / Sede</p>
                        <p className="text-[12px] font-medium text-gray-700 dark:text-project-muted">{ultimoUso.proyectoNombre}</p>
                        <p className="text-[11px] text-gray-400 dark:text-project-muted">{ultimoUso.clienteNombre} · {ultimoUso.sedeMineraNombre}</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-2">
                      <IconCalendar size={13} className="text-gray-400 dark:text-project-muted mt-0.5 flex-shrink-0" />
                      <div>
                        <p className="text-[11px] text-gray-400 dark:text-project-muted">Período</p>
                        <p className="text-[12px] font-medium text-gray-700 dark:text-project-muted">
                          {formatFecha(ultimoUso.fechaAsignacion)} — {ultimoUso.fechaDevolucion ? formatFecha(ultimoUso.fechaDevolucion) : 'En uso'}
                        </p>
                      </div>
                    </div>
                    {ultimoUso.observacionDevolucion && (
                      <div className="flex items-start gap-2 rounded-lg bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40 p-2.5">
                        <IconNote size={13} className="text-amber-600 dark:text-amber-400 mt-0.5 flex-shrink-0" />
                        <div>
                          <p className="text-[11px] text-amber-700 dark:text-amber-400 font-medium">Observación de devolución</p>
                          <p className="text-[11.5px] text-amber-800 dark:text-amber-300 mt-0.5">{ultimoUso.observacionDevolucion}</p>
                        </div>
                      </div>
                    )}
                    <div className="flex items-center justify-between pt-1">
                      <button
                        onClick={() => setMostrarHistorialUsos(true)}
                        className="flex items-center gap-1 text-[11px] text-project hover:underline"
                      >
                        <IconEye size={12} />
                        Ver historial completo
                      </button>
                      {!ultimoUso.fechaDevolucion && (
                        <button
                          onClick={() => setMostrarDevolucion(true)}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-project text-on-project hover:bg-project-hover transition-colors"
                        >
                          Registrar devolución
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </section>

              {/* ── Historial de cambios de estado ── */}
              <section>
                <h3 className="text-[11px] font-semibold text-gray-400 dark:text-project-muted uppercase tracking-wider mb-3 flex items-center gap-1.5">
                  <IconHistory size={12} />
                  Historial de cambios de estado
                </h3>

                {loading ? (
                  <div className="flex items-center justify-center h-16 text-gray-400 dark:text-project-muted">
                    <IconLoader2 size={16} className="animate-spin mr-2" />
                    <span className="text-[12px]">Cargando...</span>
                  </div>
                ) : historialEstado.length === 0 ? (
                  <div className="rounded-xl border border-black/[0.07] dark:border-white/[0.07] bg-gray-50 dark:bg-white/[0.02] p-4">
                    <p className="text-[12px] text-gray-400 dark:text-project-muted">Sin cambios de estado registrados.</p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {historialEstado.slice(0, 5).map(row => (
                      <div
                        key={row.id}
                        className="rounded-xl border border-black/[0.07] dark:border-white/[0.07] bg-gray-50 dark:bg-white/[0.02] px-3 py-2.5"
                      >
                        {(row.operatividadAnterior != null || row.operatividadNueva != null) && (
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-[10px] font-medium text-gray-400 dark:text-project-muted w-20 flex-shrink-0">Operatividad</span>
                            <span className="text-[11px] text-gray-500 dark:text-project-muted">
                              {OPERATIVIDAD_LABEL[row.operatividadAnterior ?? ''] ?? row.operatividadAnterior ?? '—'}
                            </span>
                            <span className="text-[10px] text-gray-300 dark:text-project-muted">→</span>
                            <span className={`text-[11px] font-medium ${OPERATIVIDAD_COLOR[row.operatividadNueva ?? ''] ?? 'text-gray-700 dark:text-project-muted'}`}>
                              {OPERATIVIDAD_LABEL[row.operatividadNueva ?? ''] ?? row.operatividadNueva ?? '—'}
                            </span>
                          </div>
                        )}
                        {(row.ubicacionAnterior != null || row.ubicacionNueva != null) && (
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-[10px] font-medium text-gray-400 dark:text-project-muted w-20 flex-shrink-0">Ubicación</span>
                            <span className="text-[11px] text-gray-500 dark:text-project-muted">
                              {UBICACION_LABEL[row.ubicacionAnterior as keyof typeof UBICACION_LABEL] ?? row.ubicacionAnterior}
                            </span>
                            <span className="text-[10px] text-gray-300 dark:text-project-muted">→</span>
                            <span className="text-[11px] font-medium text-gray-700 dark:text-project-muted">
                              {UBICACION_LABEL[(row.ubicacionNueva ?? '') as keyof typeof UBICACION_LABEL] ?? row.ubicacionNueva}
                            </span>
                          </div>
                        )}
                        {row.motivo && (
                          <p className="text-[10.5px] text-gray-400 dark:text-project-muted italic mb-1">&ldquo;{row.motivo}&rdquo;</p>
                        )}
                        <div className="flex items-center gap-1 mt-0.5">
                          <IconClockHour4 size={10} className="text-gray-300 dark:text-project-muted" />
                          <span className="text-[10px] text-gray-300 dark:text-project-muted">
                            {formatFechaHora(row.createdAt)}
                            {row.registradoPorNombre ? ` · ${row.registradoPorNombre}` : ''}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

            </div>
          </>
        )}
      </div>

      {mostrarHistorialUsos && equipoId && (
        <HistorialUsosModal
          equipoId={equipoId}
          onClose={() => setMostrarHistorialUsos(false)}
        />
      )}

      {mostrarDevolucion && ultimoUso && (
        <DevolucionModal
          asignacionId={ultimoUso.id}
          onClose={() => setMostrarDevolucion(false)}
          onSuccess={() => {
            setMostrarDevolucion(false);
            setCargadoParaId(null);
          }}
        />
      )}
    </>
  );
}
