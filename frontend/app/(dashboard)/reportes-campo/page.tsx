'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconChartBar,
  IconChevronDown,
  IconLoader2,
  IconRefresh,
  IconUsers,
} from '@tabler/icons-react';
import { reportesCampoService } from '@/modules/reportes-campo/reportes-campo.service';
import type {
  AvanceMonitoristasResponse,
  EstadoAvanceMonitorista,
  MonitoristaAvanceItem,
  ProyectoEnEjecucion,
} from '@/modules/reportes-campo/types';
import DashboardAvance from '@/app/(dashboard)/informes/components/DashboardAvance';

const ESTADO_CONFIG: Record<
  EstadoAvanceMonitorista,
  { label: string; badge: string; bar: string; dot: string }
> = {
  en_progreso: {
    label: 'En progreso',
    badge: 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300',
    bar: 'bg-blue-500',
    dot: 'bg-blue-500',
  },
  retrasado: {
    label: 'Retrasado',
    badge: 'bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-300',
    bar: 'bg-red-500',
    dot: 'bg-red-500',
  },
  completado: {
    label: 'Completado',
    badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
    bar: 'bg-emerald-500',
    dot: 'bg-emerald-500',
  },
};

function getErrorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'Error inesperado';
}

function fmtFecha(fecha: string): string {
  if (!fecha) return '—';
  const d = new Date(fecha + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return fecha;
  return d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function nombreCompleto(m: MonitoristaAvanceItem): string {
  return `${m.apellidos}, ${m.nombres}`.trim();
}

function BarraAvance({ pct, estado }: { pct: number; estado: EstadoAvanceMonitorista }) {
  const cfg = ESTADO_CONFIG[estado];
  return (
    <div className="flex items-center gap-2 min-w-[120px]">
      <div className="flex-1 h-2 rounded-full bg-gray-200 dark:bg-white/10 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${cfg.bar}`}
          style={{ width: `${Math.min(100, pct)}%` }}
        />
      </div>
      <span className="text-[12px] font-semibold tabular-nums w-10 text-right text-gray-700 dark:text-[#8ab4cc]">
        {pct}%
      </span>
    </div>
  );
}

export default function ReportesCampoPage() {
  const [proyectos, setProyectos] = useState<ProyectoEnEjecucion[]>([]);
  const [proyectoId, setProyectoId] = useState('');
  const [avance, setAvance] = useState<AvanceMonitoristasResponse | null>(null);
  const [loadingProyectos, setLoadingProyectos] = useState(true);
  const [loadingAvance, setLoadingAvance] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const proyectoSeleccionado = useMemo(
    () => proyectos.find((p) => p.id === proyectoId) ?? null,
    [proyectos, proyectoId],
  );

  const monitoristasAtencion = useMemo(
    () => avance?.monitoristas.filter((m) => m.requiereAtencion) ?? [],
    [avance],
  );

  const cargarAvance = useCallback(async (pid: string) => {
    if (!pid) return;
    setLoadingAvance(true);
    setError(null);
    try {
      const data = await reportesCampoService.obtenerAvanceMonitoristas(pid);
      setAvance(data);
    } catch (e) {
      setError(getErrorMessage(e));
      setAvance(null);
    } finally {
      setLoadingAvance(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const lista = await reportesCampoService.listarProyectosEnEjecucion();
        if (cancelled) return;
        setProyectos(lista);
        if (lista.length > 0) setProyectoId(lista[0].id);
      } catch (e) {
        if (cancelled) return;
        setError(getErrorMessage(e));
      } finally {
        if (!cancelled) setLoadingProyectos(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!proyectoId) return;
    let cancelled = false;

    void (async () => {
      setLoadingAvance(true);
      setError(null);
      try {
        const data = await reportesCampoService.obtenerAvanceMonitoristas(proyectoId);
        if (cancelled) return;
        setAvance(data);
      } catch (e) {
        if (cancelled) return;
        setError(getErrorMessage(e));
        setAvance(null);
      } finally {
        if (!cancelled) setLoadingAvance(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [proyectoId]);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
          Reportes de Campo
        </h1>
        <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
          Seguimiento del avance individual de monitoristas por proyecto en ejecución
        </p>
      </div>

      {error && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-400 text-[13px]">
          <IconAlertCircle size={16} />
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="ml-auto text-[11px] underline hover:no-underline"
          >
            Cerrar
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative">
          <select
            value={proyectoId}
            onChange={(e) => setProyectoId(e.target.value)}
            disabled={loadingProyectos || proyectos.length === 0}
            className="appearance-none pl-4 pr-10 py-2.5 rounded-lg border border-gray-200 dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] text-[13px] text-gray-700 dark:text-[#8ab4cc] focus:outline-none focus:ring-2 focus:ring-[#185FA5]/30 min-w-[300px]"
          >
            {proyectos.length === 0 ? (
              <option value="">Sin proyectos en ejecución</option>
            ) : (
              proyectos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.codigo ? `${p.codigo} · ` : ''}
                  {p.nombre}
                </option>
              ))
            )}
          </select>
          <IconChevronDown
            size={14}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
          />
        </div>

        <button
          type="button"
          onClick={() => void cargarAvance(proyectoId)}
          disabled={!proyectoId || loadingAvance}
          className="flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-gray-200 dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] text-[12px] text-gray-600 dark:text-[#7a9ab5] hover:bg-gray-50 dark:hover:bg-[#1a3a5c] transition-colors disabled:opacity-50"
        >
          <IconRefresh size={14} className={loadingAvance ? 'animate-spin' : ''} />
          Actualizar
        </button>
      </div>

      {proyectoSeleccionado && avance && (
        <div className="rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/80 dark:bg-blue-950/20 px-4 py-3 text-[11px] text-blue-900 dark:text-blue-200/90">
          <p className="font-semibold mb-1">¿Cómo se cuenta el avance?</p>
          <p>
            Cuentan las fichas en <strong>borrador</strong>, <strong>observadas</strong> y{' '}
            <strong>completas</strong> del mismo código de proyecto, atribuidas al{' '}
            <strong>monitorista que realizó la medición</strong> (firma de monitorista en Campo), no al
            colaborador evaluado. Use el mismo código en Fichas de campo y aquí (ej. SM-0006).
          </p>
        </div>
      )}

      {proyectoSeleccionado && avance && (
        <div className="rounded-xl border border-[#185FA5]/25 dark:border-[#185FA5]/35 bg-[#185FA5]/[0.04] dark:bg-[#185FA5]/10 px-4 py-4">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div>
              <p className="text-[13px] font-semibold text-[#0B2341] dark:text-[#8ab4cc]">
                {avance.proyecto.nombre}
              </p>
              <p className="text-[11px] text-gray-500 dark:text-[#5b7a8e] mt-0.5">
                {avance.proyecto.clienteRazonSocial} · {avance.proyecto.sedeNombre}
              </p>
              <p className="text-[11px] text-gray-500 dark:text-[#5b7a8e]">
                {fmtFecha(avance.proyecto.fechaInicio)} — {fmtFecha(avance.proyecto.fechaFin)}
              </p>
            </div>
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white dark:bg-[#0e1c2f] border border-gray-200 dark:border-white/[0.07]">
              <IconChartBar size={16} className="text-[#185FA5] dark:text-[#5a9fd4]" />
              <div>
                <p className="text-[10px] text-gray-500 dark:text-[#5b7a8e]">Avance esperado del proyecto</p>
                <p className="text-[14px] font-semibold text-[#0B2341] dark:text-[#8ab4cc]">
                  {avance.avanceEsperadoProyecto}%
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {proyectoId && (
        <DashboardAvance
          proyectoId={proyectoId}
          monitoristas={avance?.monitoristas}
          avanceEsperadoProyecto={avance?.avanceEsperadoProyecto}
          proyectoInfo={avance ? {
            fechaInicio: avance.proyecto.fechaInicio,
            fechaFin: avance.proyecto.fechaFin,
            clienteRazonSocial: avance.proyecto.clienteRazonSocial,
            sedeNombre: avance.proyecto.sedeNombre,
          } : undefined}
        />
      )}

      {monitoristasAtencion.length > 0 && (
        <div className="flex items-start gap-2 px-4 py-3 rounded-lg bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200/90 text-[12px]">
          <IconAlertTriangle size={16} className="shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold mb-1">
              {monitoristasAtencion.length} monitorista
              {monitoristasAtencion.length > 1 ? 's' : ''} requiere
              {monitoristasAtencion.length > 1 ? 'n' : ''} atención
            </p>
            <p className="text-amber-800/80 dark:text-amber-200/70">
              Se resaltan monitoristas con bajo avance o retraso respecto al cronograma del proyecto.
            </p>
          </div>
        </div>
      )}

      {loadingAvance && (
        <div className="flex items-center justify-center gap-2 py-16 text-gray-400 dark:text-[#3d5a72] text-[13px]">
          <IconLoader2 size={18} className="animate-spin" />
          Cargando avance de monitoristas...
        </div>
      )}

      {!loadingAvance && avance?.mensajeVacio && (
        <div className="flex flex-col items-center justify-center py-16 px-6 text-center rounded-xl border border-dashed border-gray-200 dark:border-white/[0.07]">
          <IconUsers size={40} className="mb-3 opacity-40 text-gray-400 dark:text-[#3d5a72]" />
          <p className="text-[13px] font-medium text-gray-600 dark:text-[#7a9ab5]">
            {avance.mensajeVacio}
          </p>
          {avance.proyecto.codigo && (
            <p className="text-[11px] text-gray-500 dark:text-[#5b7a8e] mt-2">
              Proyecto seleccionado:{' '}
              <strong className="text-gray-700 dark:text-[#8ab4cc]">{avance.proyecto.codigo}</strong>
              {' · '}
              {avance.proyecto.nombre}
            </p>
          )}
          <p className="text-[11px] text-gray-500 dark:text-[#5b7a8e] mt-3 max-w-md">
            La asignación debe hacerse en el cronograma del <strong>mismo código</strong> de proyecto.
            Si el personal aparece en otro registro con nombre similar, vuelva a asignarlo aquí.
          </p>
          <a
            href={`/cronograma/${avance.proyecto.id}`}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#185FA5] text-white text-[12px] font-medium hover:bg-[#134a82] transition-colors"
          >
            Ir a Cronograma de este proyecto
          </a>
        </div>
      )}

      {!loadingAvance && avance && !avance.mensajeVacio && avance.monitoristas.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f]">
          <table className="w-full text-[12px] min-w-[860px]">
            <thead>
              <tr className="bg-[#0B2341] text-white">
                <th className="px-4 py-3 text-left font-semibold">Monitorista</th>
                <th className="px-4 py-3 text-center font-semibold">Borradores</th>
                <th className="px-4 py-3 text-center font-semibold">Observadas</th>
                <th className="px-4 py-3 text-center font-semibold">Completadas</th>
                <th className="px-4 py-3 text-center font-semibold">Planificadas</th>
                <th className="px-4 py-3 text-left font-semibold min-w-[180px]">Avance</th>
                <th className="px-4 py-3 text-center font-semibold">Estado</th>
              </tr>
            </thead>
            <tbody>
              {avance.monitoristas.map((m) => {
                const cfg = ESTADO_CONFIG[m.estado];
                const resaltar = m.requiereAtencion;

                return (
                  <tr
                    key={m.personalId}
                    className={`border-t border-gray-100 dark:border-white/[0.05] ${
                      resaltar
                        ? 'bg-red-50/70 dark:bg-red-950/20'
                        : 'hover:bg-gray-50/50 dark:hover:bg-[#0a1828]/50'
                    }`}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {resaltar && (
                          <IconAlertTriangle
                            size={14}
                            className="text-red-500 shrink-0"
                            title="Requiere atención"
                          />
                        )}
                        <div>
                          <p className="font-medium text-gray-800 dark:text-[#8ab4cc]">
                            {nombreCompleto(m)}
                          </p>
                          {m.dni && (
                            <p className="text-[10px] text-gray-400 dark:text-[#5b7a8e]">DNI {m.dni}</p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center tabular-nums">
                      {m.fichasBorrador > 0 ? (
                        <span className="inline-flex items-center justify-center min-w-[24px] px-1.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                          {m.fichasBorrador}
                        </span>
                      ) : (
                        <span className="text-gray-300 dark:text-gray-600">0</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center tabular-nums">
                      {m.fichasObservadas > 0 ? (
                        <span className="inline-flex items-center justify-center min-w-[24px] px-1.5 py-0.5 rounded-full text-[11px] font-semibold bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300">
                          {m.fichasObservadas}
                        </span>
                      ) : (
                        <span className="text-gray-300 dark:text-gray-600">0</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center tabular-nums font-semibold text-gray-900 dark:text-gray-100">
                      {m.fichasCompletas}
                    </td>
                    <td className="px-4 py-3 text-center tabular-nums font-semibold text-gray-900 dark:text-gray-100">
                      {m.actividadesPlanificadas}
                    </td>
                    <td className="px-4 py-3">
                      <BarraAvance pct={m.porcentajeAvance} estado={m.estado} />
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold ${cfg.badge}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
                        {cfg.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {!loadingAvance && avance && !avance.mensajeVacio && avance.monitoristas.length > 0 && (
        <div className="rounded-xl border border-gray-200 dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] p-4">
          <p className="text-[12.5px] font-semibold text-[#0B2341] dark:text-[#8ab4cc] mb-3">
            Desglose de fichas por monitorista
          </p>
          <div style={{ height: Math.max(280, avance.monitoristas.length * 50) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={avance.monitoristas.map((m) => ({
                  nombre: `${m.apellidos}, ${m.nombres}`.slice(0, 25),
                  Borradores: m.fichasBorrador,
                  Observadas: m.fichasObservadas,
                  Completadas: m.fichasCompletas,
                }))}
                layout="vertical"
                margin={{ left: 10, right: 20 }}
              >
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 10 }} allowDecimals={false} />
                <YAxis type="category" dataKey="nombre" tick={{ fontSize: 10 }} width={140} interval={0} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Borradores" stackId="fichas" fill="#f59e0b" radius={[0, 0, 0, 0]} />
                <Bar dataKey="Observadas" stackId="fichas" fill="#f97316" radius={[0, 0, 0, 0]} />
                <Bar dataKey="Completadas" stackId="fichas" fill="#10b981" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {!loadingProyectos && proyectos.length === 0 && !error && (
        <div className="flex flex-col items-center justify-center py-16 text-gray-400 dark:text-[#3d5a72]">
          <IconChartBar size={40} className="mb-3 opacity-40" />
          <p className="text-[13px]">No hay proyectos en ejecución</p>
        </div>
      )}
    </div>
  );
}
