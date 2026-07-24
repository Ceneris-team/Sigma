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
} from '@tabler/icons-react';
import { informesService } from '@/modules/informes/informes.service';
import type { AvanceResponse } from '@/modules/informes/informes.types';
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

export default function DashboardAvance({ proyectoId }: { proyectoId: string }) {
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
      { nombre: 'Evaluado', valor: data.totales.evaluado, color: '#10b981' },
      { nombre: 'Pendiente', valor: data.totales.restante, color: '#a855f7' },
    ];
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
  const avanceCompleto = totales.porcentajeAvanceGeneral === 100;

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
            Programado vs. evaluado (informes aprobados) por agente ocupacional. Se actualiza automáticamente.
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

      {/* Tabla resumen */}
      <div className="overflow-x-auto rounded-lg border border-gray-200/80 dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f]">
        <table className="w-full text-[11px] border-collapse min-w-[560px]">
          <thead>
            <tr className="bg-[#0B2341] text-white">
              {['Agente ocupacional', 'Programado', 'Evaluado', 'Restante'].map((h) => (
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
                <td className="px-3 py-2 text-center text-gray-700 dark:text-[#7a9ab5]">{a.programado}</td>
                <td className="px-3 py-2 text-center font-semibold text-emerald-700 dark:text-emerald-400">
                  {a.evaluado}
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
              <td className="px-3 py-2.5 text-center text-emerald-700 dark:text-emerald-400">{totales.evaluado}</td>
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

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Programado', valor: totales.programado, color: 'text-gray-700 dark:text-[#8ab4cc]' },
            { label: 'Evaluado', valor: totales.evaluado, color: 'text-emerald-700 dark:text-emerald-400' },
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
                  <Bar dataKey="evaluado" name="Evaluado" fill="#10b981" radius={[0, 4, 4, 0]} />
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
        </div>
      )}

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
  );
}
