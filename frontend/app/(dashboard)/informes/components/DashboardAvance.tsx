'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  IconAlertTriangle,
  IconArrowUpRight,
  IconChartBar,
  IconCircleCheck,
  IconFileSpreadsheet,
  IconLoader2,
  IconMinus,
  IconTrendingUp,
  IconUsers,
} from '@tabler/icons-react';
import { informesService } from '@/modules/informes/informes.service';
import type { AvanceResponse } from '@/modules/informes/informes.types';
import type { MonitoristaAvanceItem } from '@/modules/reportes-campo/types';
import { CompletadoBadge, CompletadoBanner, CompletadoEstilos } from './CompletadoTablero';

function getErrorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'Error inesperado';
}

function colorPorPorcentaje(pct: number): string {
  if (pct >= 80) return '#10b981';
  if (pct >= 50) return '#f59e0b';
  return '#ef4444';
}

function fmtFechaCorta(fecha: string | number | undefined): string {
  if (fecha == null) return '';
  const d = new Date(`${fecha}T12:00:00`);
  if (Number.isNaN(d.getTime())) return String(fecha);
  return d.toLocaleDateString('es-PE', { day: '2-digit', month: 'short' });
}

function fmtFechaLarga(fecha: string | number | undefined): string {
  if (fecha == null) return '';
  const d = new Date(`${fecha}T12:00:00`);
  if (Number.isNaN(d.getTime())) return String(fecha);
  return d.toLocaleDateString('es-PE', { day: '2-digit', month: 'long', year: 'numeric' });
}

interface TendenciaTooltipProps {
  active?: boolean;
  label?: string | number;
  payload?: Array<{ value?: number | string }>;
}

function TendenciaTooltip({ active, payload, label }: TendenciaTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0e1c2f] px-3 py-2 shadow-[0_8px_24px_rgba(15,23,42,0.12)]">
      <p className="text-[9.5px] uppercase tracking-wide text-gray-400 dark:text-[#5b7a8e]">
        {fmtFechaLarga(label)}
      </p>
      <p className="mt-0.5 flex items-baseline gap-1 text-[15px] font-bold text-[#185FA5] dark:text-[#5a9fd4] tabular-nums">
        {payload[0].value}
        <span className="text-[9.5px] font-medium text-gray-500 dark:text-[#7a9ab5]">aprobadas acum.</span>
      </p>
    </div>
  );
}

interface DashboardAvanceProps {
  proyectoId: string;
  monitoristas?: MonitoristaAvanceItem[];
  avanceEsperadoProyecto?: number;
  proyectoInfo?: {
    fechaInicio: string;
    fechaFin: string;
    clienteRazonSocial: string;
    sedeNombre: string;
  };
}

function colorEstadoMonitorista(estado: string): string {
  if (estado === 'completado') return '#10b981';
  if (estado === 'retrasado') return '#ef4444';
  return '#3b82f6';
}

export default function DashboardAvance({ proyectoId, monitoristas, avanceEsperadoProyecto, proyectoInfo }: DashboardAvanceProps) {
  const [data, setData] = useState<AvanceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exportando, setExportando] = useState(false);

  useEffect(() => {
    if (!proyectoId) return;
    let cancelado = false;
    informesService
      .obtenerAvance(proyectoId)
      .then((res) => {
        if (cancelado) return;
        setData(res);
        setError(null);
      })
      .catch((e) => {
        if (!cancelado) setError(getErrorMessage(e));
      })
      .finally(() => {
        if (!cancelado) setLoading(false);
      });
    return () => {
      cancelado = true;
    };
  }, [proyectoId]);

  const agentesProgramados = useMemo(() => {
    if (!data) return [];
    return data.agentes.filter((a) => a.programado > 0);
  }, [data]);

  const cumplimientoOrdenado = useMemo(() => {
    return [...agentesProgramados]
      .sort((a, b) => b.porcentajeCumplimiento - a.porcentajeCumplimiento)
      .map((a) => ({ nombre: a.agenteNombre, porcentaje: a.porcentajeCumplimiento }));
  }, [agentesProgramados]);

  const distribucion = useMemo(() => {
    if (!data) return [];
    return [
      { nombre: 'Borradores', valor: data.totales.enBorrador, color: '#f59e0b' },
      { nombre: 'Observadas', valor: data.totales.observadas, color: '#f97316' },
      { nombre: 'Completadas', valor: data.totales.completadas, color: '#10b981' },
      { nombre: 'Pendiente', valor: data.totales.restante, color: '#a855f7' },
    ].filter((d) => d.valor > 0);
  }, [data]);

  const tendenciaResumen = useMemo(() => {
    const t = data?.tendencia ?? [];
    if (t.length === 0) return { actual: 0, delta: 0, pico: 0 };
    const actual = t[t.length - 1].acumulado;
    const delta = t.length > 1 ? actual - t[0].acumulado : 0;
    const pico = t.reduce((max, p) => Math.max(max, p.acumulado), 0);
    return { actual, delta, pico };
  }, [data]);

  async function exportarExcel() {
    if (!proyectoId || !data) return;
    setExportando(true);
    try {
      const codigo = data.proyecto.codigo ?? 'proyecto';
      await informesService.exportarAvanceExcel(proyectoId, `resumen-ejecutivo-${codigo}.xlsx`);
    } catch (e) {
      setError(getErrorMessage(e));
    } finally {
      setExportando(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-xl border border-[#185FA5]/25 dark:border-[#185FA5]/35 bg-[#185FA5]/[0.04] dark:bg-[#185FA5]/10 px-4 py-10 flex items-center justify-center gap-2 text-gray-400 dark:text-[#5b7a8e] text-[12px]">
        <IconLoader2 size={16} className="animate-spin" />
        Cargando avance de evaluaciones...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-950/20 px-4 py-4 text-[12px] text-red-700 dark:text-red-400">
        {error}
      </div>
    );
  }

  if (!data) return null;

  const { totales } = data;
  const pctColor = colorPorPorcentaje(totales.porcentajeAvanceGeneral);
  const avanceCompleto = totales.porcentajeAvanceGeneral >= 100 && totales.restante === 0;

  return (
    <div className="rounded-xl border border-[#185FA5]/25 dark:border-[#185FA5]/35 bg-[#185FA5]/[0.04] dark:bg-[#185FA5]/10 px-4 py-4 space-y-5">
      <CompletadoEstilos />
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <IconChartBar size={18} className="text-[#185FA5] dark:text-[#5a9fd4]" />
            <p className="text-[12.5px] font-semibold text-[#0B2341] dark:text-[#8ab4cc]">
              Avance de evaluaciones ocupacionales
            </p>
          </div>
          <p className="text-[11px] text-gray-500 dark:text-[#5b7a8e] mt-1 max-w-2xl">
            Programado vs. avance real por agente ocupacional. Incluye borradores, observadas y completadas.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void exportarExcel()}
          disabled={exportando}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-white dark:bg-[#0e1c2f] text-[11.5px] font-medium text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors disabled:opacity-50 shrink-0"
        >
          {exportando ? <IconLoader2 size={14} className="animate-spin" /> : <IconFileSpreadsheet size={14} />}
          Exportar Resumen Ejecutivo
        </button>
      </div>

      <CompletadoBanner show={avanceCompleto} />

      {/* Avance esperado del proyecto */}
      {avanceEsperadoProyecto != null && proyectoInfo && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-lg border border-blue-200/80 dark:border-blue-500/20 bg-gradient-to-r from-blue-50/80 to-white dark:from-blue-950/20 dark:to-[#0e1c2f] px-4 py-3">
          <div className="flex-1 min-w-0">
            <p className="text-[11px] text-gray-500 dark:text-[#5b7a8e]">
              {proyectoInfo.clienteRazonSocial} · {proyectoInfo.sedeNombre}
            </p>
            <p className="text-[10.5px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
              {fmtFechaLarga(proyectoInfo.fechaInicio)} — {fmtFechaLarga(proyectoInfo.fechaFin)}
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white dark:bg-[#0e1c2f] border border-gray-200 dark:border-white/[0.07]">
              <IconChartBar size={15} className="text-[#185FA5] dark:text-[#5a9fd4]" />
              <div>
                <p className="text-[9.5px] text-gray-500 dark:text-[#5b7a8e] leading-none">Avance esperado</p>
                <p className="text-[14px] font-bold text-[#0B2341] dark:text-[#8ab4cc] mt-0.5 tabular-nums">
                  {avanceEsperadoProyecto}%
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white dark:bg-[#0e1c2f] border border-gray-200 dark:border-white/[0.07]">
              <IconTrendingUp size={15} className="text-emerald-600 dark:text-emerald-400" />
              <div>
                <p className="text-[9.5px] text-gray-500 dark:text-[#5b7a8e] leading-none">Avance real</p>
                <p className="text-[14px] font-bold tabular-nums mt-0.5" style={{ color: pctColor }}>
                  {totales.porcentajeAvanceGeneral}%
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tabla resumen */}
      <div className="overflow-x-auto rounded-lg border border-gray-200/80 dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f]">
        <table className="w-full text-[11px] border-collapse min-w-[660px]">
          <thead>
            <tr className="bg-[#0B2341] text-white">
              {['Agente ocupacional', 'Programado', 'En Borrador', 'Observado', 'Completado', 'Restante'].map((h) => (
                <th key={h} className="px-3 py-2.5 font-semibold text-center whitespace-nowrap">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.agentes.map((a, idx) => (
              <tr
                key={a.agenteId}
                className={`border-t border-gray-100 dark:border-white/[0.05] ${
                  idx % 2 === 0 ? 'bg-gray-50/50 dark:bg-[#0a1828]/50' : ''
                }`}
              >
                <td className="px-3 py-2 text-left font-semibold text-gray-900 dark:text-[#c3d4e0]">
                  {a.agenteNombre}
                </td>
                <td className="px-3 py-2 text-center text-gray-900 dark:text-gray-100 font-semibold">{a.programado}</td>
                <td className="px-3 py-2 text-center">
                  {a.enBorrador > 0 ? (
                    <span className="inline-flex items-center justify-center min-w-[22px] px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                      {a.enBorrador}
                    </span>
                  ) : (
                    <span className="text-gray-300 dark:text-gray-600">0</span>
                  )}
                </td>
                <td className="px-3 py-2 text-center">
                  {a.observadas > 0 ? (
                    <span className="inline-flex items-center justify-center min-w-[22px] px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300">
                      {a.observadas}
                    </span>
                  ) : (
                    <span className="text-gray-300 dark:text-gray-600">0</span>
                  )}
                </td>
                <td className="px-3 py-2 text-center font-semibold text-emerald-700 dark:text-emerald-400">
                  {a.completadas}
                </td>
                <td className="px-3 py-2 text-center font-semibold text-purple-700 dark:text-purple-400">
                  {a.restante}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-[#0B2341]/20 bg-[#185FA5]/[0.08] dark:bg-[#185FA5]/15 font-bold text-gray-900 dark:text-[#c3d4e0]">
              <td className="px-3 py-2.5 text-left">TOTAL</td>
              <td className="px-3 py-2.5 text-center">{totales.programado}</td>
              <td className="px-3 py-2.5 text-center text-amber-700 dark:text-amber-400">{totales.enBorrador}</td>
              <td className="px-3 py-2.5 text-center text-orange-700 dark:text-orange-400">{totales.observadas}</td>
              <td className="px-3 py-2.5 text-center text-emerald-700 dark:text-emerald-400">{totales.completadas}</td>
              <td className="px-3 py-2.5 text-center text-purple-700 dark:text-purple-400">{totales.restante}</td>
            </tr>
          </tfoot>
        </table>
        {data.agentes.length === 0 && (
          <p className="text-[11px] text-gray-500 dark:text-[#5b7a8e] py-4 text-center">
            No hay metas de monitoreo ni evaluaciones registradas para este proyecto.
          </p>
        )}
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-lg border border-gray-200/80 dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] p-4">
          <div className="flex items-center justify-between mb-2">
            <p className="text-[11.5px] font-semibold text-gray-700 dark:text-[#8ab4cc]">Porcentaje de avance general</p>
            {avanceCompleto ? (
              <CompletadoBadge show={avanceCompleto} />
            ) : (
              <span className="text-[13px] font-bold" style={{ color: pctColor }}>
                {totales.porcentajeAvanceGeneral}%
              </span>
            )}
          </div>
          <div className="h-2.5 rounded-full bg-gray-100 dark:bg-white/[0.06] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${avanceCompleto ? 'completado-barra--especial' : ''}`}
              style={{ width: `${Math.min(100, totales.porcentajeAvanceGeneral)}%`, backgroundColor: pctColor }}
            />
          </div>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
          {[
            { label: 'Programado', valor: totales.programado, color: 'text-gray-700 dark:text-[#8ab4cc]' },
            { label: 'Borradores', valor: totales.enBorrador, color: 'text-amber-700 dark:text-amber-400' },
            { label: 'Observadas', valor: totales.observadas, color: 'text-orange-700 dark:text-orange-400' },
            { label: 'Completadas', valor: totales.completadas, color: 'text-emerald-700 dark:text-emerald-400' },
            { label: 'Pendiente', valor: totales.restante, color: 'text-purple-700 dark:text-purple-400' },
            {
              label: '% Avance',
              valor: `${totales.porcentajeAvanceGeneral}%`,
              color: 'text-[#185FA5] dark:text-[#5a9fd4]',
              esAvance: true,
            },
          ].map((k) => (
            <div
              key={k.label}
              className="rounded-lg border border-gray-200/80 dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] p-3 text-center"
            >
              <p className="text-[10px] text-gray-500 dark:text-[#5b7a8e]">{k.label}</p>
              {k.esAvance && avanceCompleto ? (
                <div className="mt-1 flex justify-center">
                  <CompletadoBadge show={avanceCompleto} />
                </div>
              ) : (
                <p className={`text-[15px] font-bold mt-0.5 ${k.color}`}>{k.valor}</p>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Gráficos ejecutivos */}
      {data.agentes.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-lg border border-gray-200/80 dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] p-3">
            <p className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-2">Avance por agente</p>
            <div style={{ height: Math.max(256, agentesProgramados.length * 34) }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={agentesProgramados} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis type="number" tick={{ fontSize: 10 }} allowDecimals={false} />
                  <YAxis type="category" dataKey="agenteNombre" tick={{ fontSize: 9 }} width={110} interval={0} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                  <Bar dataKey="programado" name="Programado" fill="#94a3b8" radius={[0, 4, 4, 0]} />
                  <Bar dataKey="enBorrador" name="Borradores" fill="#f59e0b" radius={[0, 4, 4, 0]} />
                  <Bar dataKey="observadas" name="Observadas" fill="#f97316" radius={[0, 4, 4, 0]} />
                  <Bar dataKey="completadas" name="Completadas" fill="#10b981" radius={[0, 4, 4, 0]} />
                  <Bar dataKey="restante" name="Restante" fill="#a855f7" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-lg border border-gray-200/80 dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] p-3">
            <p className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-2">Cumplimiento %</p>
            <div style={{ height: Math.max(256, cumplimientoOrdenado.length * 34) }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={cumplimientoOrdenado} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis type="number" tick={{ fontSize: 10 }} unit="%" />
                  <YAxis type="category" dataKey="nombre" tick={{ fontSize: 9 }} width={110} interval={0} />
                  <Tooltip formatter={(v) => `${v}%`} />
                  <Bar dataKey="porcentaje" radius={[0, 4, 4, 0]}>
                    {cumplimientoOrdenado.map((c, i) => (
                      <Cell key={i} fill={colorPorPorcentaje(c.porcentaje)} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-lg border border-gray-200/80 dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] p-3">
            <p className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-2">Distribución general</p>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={distribucion}
                    dataKey="valor"
                    nameKey="nombre"
                    innerRadius={55}
                    outerRadius={85}
                    label={({ name, value }) => `${name}: ${value}`}
                  >
                    {distribucion.map((d, i) => (
                      <Cell key={i} fill={d.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="relative overflow-hidden rounded-lg border border-gray-200/80 dark:border-white/[0.07] bg-gradient-to-br from-white to-[#185FA5]/[0.04] dark:from-[#0e1c2f] dark:to-[#185FA5]/[0.08] p-3 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
            {/* Acento superior tipo tablero */}
            <span className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-[#2563EB] via-[#185FA5] to-transparent" />

            <div className="flex items-start justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#185FA5]/10 text-[#185FA5] dark:bg-[#185FA5]/20 dark:text-[#5a9fd4]">
                  <IconTrendingUp size={15} stroke={2.2} />
                </span>
                <div>
                  <p className="text-[11px] font-semibold text-gray-700 dark:text-gray-200 leading-none">
                    Tendencia de avance
                  </p>
                  <p className="text-[9.5px] text-gray-400 dark:text-[#5b7a8e] mt-1">Aprobadas acumuladas en el tiempo</p>
                </div>
              </div>

              {data.tendencia.length > 0 && (
                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right leading-none">
                    <p className="text-[20px] font-bold text-[#0B2341] dark:text-white tabular-nums">
                      {tendenciaResumen.actual}
                    </p>
                    <p className="text-[8.5px] uppercase tracking-wide text-gray-400 dark:text-[#5b7a8e] mt-1">actual</p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9.5px] font-bold ${
                      tendenciaResumen.delta > 0
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
                        : 'bg-gray-100 text-gray-500 dark:bg-white/[0.06] dark:text-[#7a9ab5]'
                    }`}
                  >
                    {tendenciaResumen.delta > 0 ? <IconArrowUpRight size={11} /> : <IconMinus size={11} />}
                    {tendenciaResumen.delta > 0 ? `+${tendenciaResumen.delta}` : '0'}
                  </span>
                </div>
              )}
            </div>

            <div className="h-52">
              {data.tendencia.length > 1 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.tendencia} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="tendenciaFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#2563EB" stopOpacity={0.32} />
                        <stop offset="100%" stopColor="#185FA5" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="tendenciaStroke" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor="#2563EB" />
                        <stop offset="100%" stopColor="#185FA5" />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="4 4" vertical={false} opacity={0.25} />
                    <XAxis
                      dataKey="fecha"
                      tickFormatter={fmtFechaCorta}
                      tick={{ fontSize: 9, fill: '#94a3b8' }}
                      axisLine={false}
                      tickLine={false}
                      minTickGap={24}
                      padding={{ left: 6, right: 6 }}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: '#94a3b8' }}
                      allowDecimals={false}
                      width={28}
                      axisLine={false}
                      tickLine={false}
                    />
                    {tendenciaResumen.pico > 0 && (
                      <ReferenceLine
                        y={tendenciaResumen.pico}
                        stroke="#94a3b8"
                        strokeDasharray="2 4"
                        strokeOpacity={0.5}
                      />
                    )}
                    <Tooltip
                      content={<TendenciaTooltip />}
                      cursor={{ stroke: '#185FA5', strokeWidth: 1, strokeDasharray: '4 4' }}
                    />
                    <Area
                      type="monotone"
                      dataKey="acumulado"
                      name="Aprobadas (acum.)"
                      stroke="url(#tendenciaStroke)"
                      strokeWidth={2.5}
                      fill="url(#tendenciaFill)"
                      dot={{ r: 3, fill: '#fff', stroke: '#185FA5', strokeWidth: 2 }}
                      activeDot={{ r: 5, fill: '#185FA5', stroke: '#fff', strokeWidth: 2 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex flex-col items-center justify-center gap-1.5 text-center">
                  <IconTrendingUp size={26} className="text-gray-300 dark:text-[#3d5a72]" />
                  <p className="text-[11px] text-gray-400 dark:text-[#5b7a8e]">
                    Aún no hay suficientes datos para mostrar la tendencia.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Desglose de fichas por monitorista + Observaciones ejecutivas (ancho completo) */}
          {monitoristas && monitoristas.length > 0 && (
            <div className="lg:col-span-2 flex flex-col gap-4">
              <div className="rounded-lg border border-gray-200/80 dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] p-3">
                <p className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-2">
                  Desglose de fichas por monitorista
                </p>
                <div className="h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={monitoristas.map((m) => ({
                        nombre: `${m.apellidos.split(' ')[0]}, ${m.nombres.split(' ')[0]}`,
                        Borradores: m.fichasBorrador,
                        Observadas: m.fichasObservadas,
                        Completadas: m.fichasCompletas,
                      }))}
                      margin={{ top: 8, right: 20, left: 4, bottom: 60 }}
                      barSize={22}
                    >
                      <CartesianGrid strokeDasharray="3 3" opacity={0.2} vertical={false} />
                      <XAxis
                        dataKey="nombre"
                        tick={{ fontSize: 9 }}
                        interval={0}
                        angle={-40}
                        textAnchor="end"
                        height={80}
                      />
                      <YAxis type="number" tick={{ fontSize: 10 }} allowDecimals={false} width={32} />
                      <Tooltip />
                      <Legend verticalAlign="top" wrapperStyle={{ fontSize: 10, paddingBottom: 8 }} />
                      <Bar dataKey="Borradores" stackId="fichas" fill="#f59e0b" />
                      <Bar dataKey="Observadas" stackId="fichas" fill="#f97316" />
                      <Bar dataKey="Completadas" stackId="fichas" fill="#10b981" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Observaciones ejecutivas */}
              {data.alertas.length > 0 && (
                <div className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50/60 dark:bg-amber-950/15 p-3">
                  <p className="text-[11.5px] font-semibold text-amber-800 dark:text-amber-300 mb-2 flex items-center gap-1.5">
                    <IconAlertTriangle size={14} />
                    Observaciones ejecutivas
                  </p>
                  <ul className="space-y-1.5">
                    {data.alertas.map((al, i) => (
                      <li
                        key={i}
                        className="text-[11px] flex items-start gap-1.5 text-gray-700 dark:text-[#a8c5dc]"
                      >
                        {al.tipo === 'completo' ? (
                          <IconCircleCheck size={13} className="text-emerald-600 mt-0.5 shrink-0" />
                        ) : (
                          <IconAlertTriangle
                            size={13}
                            className={`mt-0.5 shrink-0 ${
                              al.tipo === 'sin_evaluaciones' || al.tipo === 'bajo_avance'
                                ? 'text-red-500'
                                : 'text-amber-500'
                            }`}
                          />
                        )}
                        {al.mensaje}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Observaciones ejecutivas (cuando no hay monitoristas para el layout combinado) */}
      {(!monitoristas || monitoristas.length === 0) && data.alertas.length > 0 && (
        <div className="rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50/60 dark:bg-amber-950/15 p-3">
          <p className="text-[11.5px] font-semibold text-amber-800 dark:text-amber-300 mb-2 flex items-center gap-1.5">
            <IconAlertTriangle size={14} />
            Observaciones ejecutivas
          </p>
          <ul className="space-y-1.5">
            {data.alertas.map((al, i) => (
              <li
                key={i}
                className="text-[11px] flex items-start gap-1.5 text-gray-700 dark:text-[#a8c5dc]"
              >
                {al.tipo === 'completo' ? (
                  <IconCircleCheck size={13} className="text-emerald-600 mt-0.5 shrink-0" />
                ) : (
                  <IconAlertTriangle
                    size={13}
                    className={`mt-0.5 shrink-0 ${
                      al.tipo === 'sin_evaluaciones' || al.tipo === 'bajo_avance'
                        ? 'text-red-500'
                        : 'text-amber-500'
                    }`}
                  />
                )}
                {al.mensaje}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Avance por monitorista */}
      {monitoristas && monitoristas.length > 0 && (
        <div className="relative overflow-hidden rounded-lg border border-gray-200/80 dark:border-white/[0.07] bg-gradient-to-br from-white to-[#185FA5]/[0.03] dark:from-[#0e1c2f] dark:to-[#185FA5]/[0.06] p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
          <span className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-[#3b82f6] via-[#10b981] to-transparent" />

          <div className="flex items-center gap-2 mb-4">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#185FA5]/10 text-[#185FA5] dark:bg-[#185FA5]/20 dark:text-[#5a9fd4]">
              <IconUsers size={15} stroke={2.2} />
            </span>
            <div>
              <p className="text-[11.5px] font-semibold text-gray-700 dark:text-gray-200 leading-none">
                Fichas de campo por monitorista
              </p>
              <p className="text-[9.5px] text-gray-400 dark:text-[#5b7a8e] mt-1">
                Desglose individual: borradores, observadas y completadas
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {monitoristas.map((m) => {
              const total = m.fichasBorrador + m.fichasObservadas + m.fichasCompletas;
              const max = Math.max(total, m.actividadesPlanificadas, 1);
              const nombre = `${m.apellidos}, ${m.nombres}`.trim();

              return (
                <div
                  key={m.personalId}
                  className={`rounded-lg border px-3 py-2.5 transition-colors ${
                    m.requiereAtencion
                      ? 'border-red-200 dark:border-red-500/25 bg-red-50/50 dark:bg-red-950/15'
                      : 'border-gray-100 dark:border-white/[0.05] bg-white/60 dark:bg-[#0a1828]/40'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2 min-w-0">
                      {m.requiereAtencion && (
                        <IconAlertTriangle size={12} className="text-red-500 shrink-0" />
                      )}
                      <p className="text-[11px] font-semibold text-gray-800 dark:text-[#c3d4e0] truncate">
                        {nombre}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold"
                        style={{
                          backgroundColor: `${colorEstadoMonitorista(m.estado)}18`,
                          color: colorEstadoMonitorista(m.estado),
                        }}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: colorEstadoMonitorista(m.estado) }}
                        />
                        {m.estado === 'completado' ? 'Completado' : m.estado === 'retrasado' ? 'Retrasado' : 'En progreso'}
                      </span>
                      <span className="text-[11px] font-bold tabular-nums text-gray-700 dark:text-[#8ab4cc]">
                        {m.porcentajeAvance}%
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-3.5 rounded-full bg-gray-100 dark:bg-white/[0.06] overflow-hidden flex">
                      {m.fichasCompletas > 0 && (
                        <div
                          className="h-full bg-emerald-500 transition-all"
                          style={{ width: `${(m.fichasCompletas / max) * 100}%` }}
                          title={`Completadas: ${m.fichasCompletas}`}
                        />
                      )}
                      {m.fichasObservadas > 0 && (
                        <div
                          className="h-full bg-orange-400 transition-all"
                          style={{ width: `${(m.fichasObservadas / max) * 100}%` }}
                          title={`Observadas: ${m.fichasObservadas}`}
                        />
                      )}
                      {m.fichasBorrador > 0 && (
                        <div
                          className="h-full bg-amber-400 transition-all"
                          style={{ width: `${(m.fichasBorrador / max) * 100}%` }}
                          title={`Borradores: ${m.fichasBorrador}`}
                        />
                      )}
                    </div>
                    <span className="text-[10px] tabular-nums text-gray-400 dark:text-[#5b7a8e] w-12 text-right shrink-0">
                      {total}/{m.actividadesPlanificadas}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 mt-1.5">
                    {m.fichasCompletas > 0 && (
                      <span className="flex items-center gap-1 text-[9.5px] text-emerald-700 dark:text-emerald-400">
                        <span className="w-2 h-2 rounded-sm bg-emerald-500" />
                        {m.fichasCompletas} completadas
                      </span>
                    )}
                    {m.fichasObservadas > 0 && (
                      <span className="flex items-center gap-1 text-[9.5px] text-orange-700 dark:text-orange-400">
                        <span className="w-2 h-2 rounded-sm bg-orange-400" />
                        {m.fichasObservadas} observadas
                      </span>
                    )}
                    {m.fichasBorrador > 0 && (
                      <span className="flex items-center gap-1 text-[9.5px] text-amber-700 dark:text-amber-400">
                        <span className="w-2 h-2 rounded-sm bg-amber-400" />
                        {m.fichasBorrador} borradores
                      </span>
                    )}
                    {total === 0 && (
                      <span className="text-[9.5px] text-gray-400 dark:text-[#5b7a8e]">Sin fichas registradas</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

    </div>
  );
}
