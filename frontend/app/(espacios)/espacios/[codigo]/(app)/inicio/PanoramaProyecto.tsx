'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  IconAlertTriangle,
  IconArrowRight,
  IconChartBar,
  IconChartDonut,
  IconCircleCheck,
  IconClipboardList,
  IconClockHour4,
  IconTrendingUp,
} from '@tabler/icons-react';
import { useResumenCalibracion } from '@/modules/equipos/hooks';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';
import { informesService } from '@/modules/informes/informes.service';
import type { AvanceResponse } from '@/modules/informes/informes.types';
import { useTheme } from '@/modules/theme/ThemeContext';

// Los colores de estado son los de DashboardAvance; "por iniciar" va en gris porque aún no es un estado.
export const COLOR = {
  aprobado: '#10b981',
  observado: '#f97316',
  porVencer: '#f59e0b',
  vencido: '#ef4444',
  neutro: '#94a3b8',
  neutroOscuro: '#64748b',
};

/** Agentes que caben en la gráfica; el detalle completo sigue en Informes. */
const MAX_AGENTES = 8;

/** Azul de la marca que se lee sobre la superficie del tema activo. */
export function useColoresGrafico() {
  const { theme } = useTheme();
  const claro = theme === 'light';
  return {
    serie: claro ? '#185FA5' : '#5ba3d9',
    pista: claro ? '#EEF2F7' : 'rgba(255,255,255,0.06)',
    rejilla: claro ? '#EDF0F4' : 'rgba(255,255,255,0.06)',
    eje: claro ? '#6B7280' : '#7a9ab5',
    neutro: claro ? COLOR.neutro : COLOR.neutroOscuro,
  };
}

function getErrorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'Error inesperado';
}

function fmtFecha(fecha: string | number | undefined, mes: 'short' | 'long' = 'short'): string {
  if (fecha == null) return '';
  const d = new Date(`${fecha}T12:00:00`);
  if (Number.isNaN(d.getTime())) return String(fecha);
  return d.toLocaleDateString('es-PE', { day: '2-digit', month: mes });
}

// ── Piezas comunes ────────────────────────────────────────────────────────────

export function Tarjeta({
  titulo,
  subtitulo,
  icono,
  children,
  className = '',
}: {
  titulo: string;
  subtitulo?: string;
  icono: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(11,35,65,0.04)] ${className}`}>
      <div className="flex items-center gap-2.5 px-5 py-3 border-b border-black/[0.06] dark:border-white/[0.06]">
        <div className="w-8 h-8 shrink-0 rounded-lg bg-blue-50 dark:bg-blue-950/40 flex items-center justify-center text-[#185FA5] dark:text-[#5ba3d9]">
          {icono}
        </div>
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-gray-700 dark:text-[#7a9ab5]">{titulo}</p>
          {subtitulo && <p className="text-[11px] text-gray-400 dark:text-[#5b7a8e]">{subtitulo}</p>}
        </div>
      </div>
      <div className="px-5 py-4">{children}</div>
    </div>
  );
}

export function CajaTooltip({ titulo, valor, detalle }: { titulo: string; valor: string | number; detalle: string }) {
  return (
    <div className="rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0e1c2f] px-3 py-2 shadow-[0_8px_24px_rgba(15,23,42,0.12)]">
      <p className="text-[10px] uppercase tracking-wide text-gray-400 dark:text-[#5b7a8e]">{titulo}</p>
      <p className="mt-0.5 flex items-baseline gap-1 text-[15px] font-bold text-gray-800 dark:text-[#8ab4cc] tabular-nums">
        {valor}
        <span className="text-[10px] font-medium text-gray-500 dark:text-[#7a9ab5]">{detalle}</span>
      </p>
    </div>
  );
}

export interface Segmento {
  nombre: string;
  valor: number;
  color: string;
}

interface TooltipSegmentoProps {
  active?: boolean;
  payload?: Array<{ payload?: Segmento }>;
  detalle: string;
}

function TooltipSegmento({ active, payload, detalle }: TooltipSegmentoProps) {
  const s = payload?.[0]?.payload;
  if (!active || !s) return null;
  return <CajaTooltip titulo={s.nombre} valor={s.valor} detalle={detalle} />;
}

/** Dona de parte a todo: el total al centro y cada estado con su etiqueta y su cifra al lado. */
export function DonaEstados({ segmentos, total, unidad }: { segmentos: Segmento[]; total: number; unidad: string }) {
  const visibles = segmentos.filter((s) => s.valor > 0);
  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <div className="relative h-[168px] w-[168px] shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={visibles}
              dataKey="valor"
              nameKey="nombre"
              innerRadius={58}
              outerRadius={80}
              startAngle={90}
              endAngle={-270}
              paddingAngle={visibles.length > 1 ? 2 : 0}
              stroke="none"
              isAnimationActive={false}
            >
              {visibles.map((s) => (
                <Cell key={s.nombre} fill={s.color} />
              ))}
            </Pie>
            <Tooltip content={<TooltipSegmento detalle={unidad} />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[26px] font-bold leading-none text-[#0B2341] dark:text-white tabular-nums">{total}</span>
          <span className="mt-1 text-[10.5px] text-gray-400 dark:text-[#5b7a8e]">{unidad}</span>
        </div>
      </div>
      <ul className="w-full flex-1 space-y-2">
        {segmentos.map((s) => (
          <li key={s.nombre} className="flex items-center justify-between gap-3 text-[12px]">
            <span className="flex items-center gap-2 text-gray-600 dark:text-[#7a9ab5]">
              <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: s.color }} />
              {s.nombre}
            </span>
            <span className="font-semibold text-gray-800 dark:text-[#8ab4cc] tabular-nums">{s.valor}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Indicador({
  etiqueta,
  valor,
  icono,
}: {
  etiqueta: string;
  valor: number | string;
  icono: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-black/[0.07] dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] px-4 py-3.5 shadow-[0_1px_2px_rgba(11,35,65,0.04)]">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#185FA5]/10 dark:bg-[#185FA5]/20 text-[#185FA5] dark:text-[#5ba3d9]">
        {icono}
      </div>
      <div className="min-w-0">
        <p className="text-[22px] font-bold leading-none text-[#0B2341] dark:text-white tabular-nums">{valor}</p>
        <p className="mt-1 text-[11px] text-gray-500 dark:text-[#5b7a8e]">{etiqueta}</p>
      </div>
    </div>
  );
}

export function Esqueleto() {
  return (
    <div className="animate-pulse space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-[74px] rounded-2xl bg-gray-100 dark:bg-white/[0.05]" />
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {[0, 1].map((i) => (
          <div key={i} className="h-72 rounded-2xl bg-gray-100 dark:bg-white/[0.05]" />
        ))}
      </div>
    </div>
  );
}

// ── Gráficos del avance ───────────────────────────────────────────────────────

const MAX_FILAS = 8;

export interface FilaConteo {
  nombre: string;
  valor: number;
  detalle?: string;
}

interface TooltipConteoProps {
  active?: boolean;
  payload?: Array<{ payload?: FilaConteo }>;
  unidad: string;
}

function TooltipConteo({ active, payload, unidad }: TooltipConteoProps) {
  const f = payload?.[0]?.payload;
  if (!active || !f) return null;
  return <CajaTooltip titulo={f.nombre} valor={f.valor} detalle={f.detalle ?? unidad} />;
}

/** Barras horizontales de un solo color con las filas más altas. */
export function BarrasConteo({ filas, unidad, altoMinimo = 0 }: { filas: FilaConteo[]; unidad: string; altoMinimo?: number }) {
  const colores = useColoresGrafico();
  const visibles = filas.slice(0, MAX_FILAS);
  return (
    <div style={{ height: Math.max(altoMinimo, visibles.length * 30 + 8) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={visibles} layout="vertical" margin={{ top: 4, right: 40, bottom: 4, left: 0 }} barCategoryGap={8}>
          <XAxis type="number" hide allowDecimals={false} />
          <YAxis
            type="category"
            dataKey="nombre"
            width={130}
            axisLine={false}
            tickLine={false}
            interval={0}
            tick={{ fontSize: 11, fill: colores.eje }}
          />
          <Tooltip cursor={false} content={<TooltipConteo unidad={unidad} />} />
          <Bar dataKey="valor" fill={colores.serie} radius={4} maxBarSize={12} isAnimationActive={false}>
            <LabelList dataKey="valor" position="right" style={{ fontSize: 11, fontWeight: 600, fill: colores.eje }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

interface FilaAgente {
  nombre: string;
  porcentaje: number;
  programado: number;
  conAvance: number;
}

interface TooltipAgenteProps {
  active?: boolean;
  payload?: Array<{ payload?: FilaAgente }>;
}

function TooltipAgente({ active, payload }: TooltipAgenteProps) {
  const f = payload?.[0]?.payload;
  if (!active || !f) return null;
  return <CajaTooltip titulo={f.nombre} valor={`${f.porcentaje}%`} detalle={`${f.conAvance} de ${f.programado} programadas`} />;
}

function AvancePorAgente({ avance }: { avance: AvanceResponse }) {
  const colores = useColoresGrafico();
  // Primero los más atrasados: es lo que hay que atender.
  const filas = useMemo<FilaAgente[]>(
    () =>
      avance.agentes
        .map((a) => ({
          nombre: a.agenteNombre,
          porcentaje: a.porcentajeCumplimiento,
          programado: a.programado,
          conAvance: a.enBorrador + a.observadas + a.completadas,
        }))
        .sort((a, b) => a.porcentaje - b.porcentaje || a.nombre.localeCompare(b.nombre)),
    [avance],
  );
  const visibles = filas.slice(0, MAX_AGENTES);
  const ocultos = filas.length - visibles.length;

  return (
    <Tarjeta
      titulo="Avance por agente"
      subtitulo={ocultos > 0 ? `Los ${MAX_AGENTES} más atrasados de ${filas.length}` : 'Del más atrasado al más avanzado'}
      icono={<IconChartBar size={16} />}
    >
      <div style={{ height: visibles.length * 30 + 8 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={visibles} layout="vertical" margin={{ top: 4, right: 40, bottom: 4, left: 0 }} barCategoryGap={8}>
            <XAxis type="number" domain={[0, 100]} hide />
            <YAxis
              type="category"
              dataKey="nombre"
              width={150}
              axisLine={false}
              tickLine={false}
              interval={0}
              tick={{ fontSize: 11, fill: colores.eje }}
            />
            <Tooltip cursor={false} content={<TooltipAgente />} />
            <Bar
              dataKey="porcentaje"
              fill={colores.serie}
              radius={4}
              maxBarSize={12}
              minPointSize={3}
              background={{ fill: colores.pista, radius: 4 }}
              isAnimationActive={false}
            >
              <LabelList
                dataKey="porcentaje"
                position="right"
                formatter={(v) => `${String(v)}%`}
                style={{ fontSize: 11, fontWeight: 600, fill: colores.eje }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Tarjeta>
  );
}

function EstadoFichas({ avance }: { avance: AvanceResponse }) {
  const colores = useColoresGrafico();
  const { totales } = avance;
  const segmentos: Segmento[] = [
    { nombre: 'Completadas', valor: totales.completadas, color: COLOR.aprobado },
    { nombre: 'En borrador', valor: totales.enBorrador, color: colores.serie },
    { nombre: 'Observadas', valor: totales.observadas, color: COLOR.observado },
    { nombre: 'Por iniciar', valor: totales.restante, color: colores.neutro },
  ];
  const total = segmentos.reduce((acc, s) => acc + s.valor, 0);
  return (
    <Tarjeta titulo="Estado de las fichas" subtitulo="Fichas registradas y evaluaciones por iniciar" icono={<IconChartDonut size={16} />}>
      <DonaEstados segmentos={segmentos} total={total} unidad="evaluaciones" />
    </Tarjeta>
  );
}

interface TooltipTendenciaProps {
  active?: boolean;
  label?: string | number;
  payload?: Array<{ value?: number | string }>;
  detalle: string;
}

function TooltipTendencia({ active, label, payload, detalle }: TooltipTendenciaProps) {
  if (!active || !payload?.length) return null;
  return <CajaTooltip titulo={fmtFecha(label, 'long')} valor={payload[0].value ?? 0} detalle={detalle} />;
}

/** Curva de un acumulado por fecha; con menos de dos fechas no hay curva que trazar. */
export function CurvaAcumulada({
  titulo,
  subtitulo,
  puntos,
  detalle,
  idRelleno,
}: {
  titulo: string;
  subtitulo: string;
  puntos: { fecha: string; acumulado: number }[];
  detalle: string;
  idRelleno: string;
}) {
  const colores = useColoresGrafico();
  return (
    <Tarjeta titulo={titulo} subtitulo={subtitulo} icono={<IconTrendingUp size={16} />}>
      {puntos.length < 2 ? (
        <p className="py-6 text-center text-[12px] text-gray-400 dark:text-[#5b7a8e]">
          La curva aparece cuando haya registros en al menos dos fechas de campo.
        </p>
      ) : (
        <div className="h-[200px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={puntos} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id={idRelleno} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={colores.serie} stopOpacity={0.22} />
                  <stop offset="100%" stopColor={colores.serie} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke={colores.rejilla} />
              <XAxis
                dataKey="fecha"
                tickFormatter={(v) => fmtFecha(v)}
                axisLine={false}
                tickLine={false}
                minTickGap={32}
                tick={{ fontSize: 11, fill: colores.eje }}
              />
              <YAxis width={32} allowDecimals={false} axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: colores.eje }} />
              <Tooltip cursor={{ stroke: colores.eje, strokeWidth: 1 }} content={<TooltipTendencia detalle={detalle} />} />
              <Area
                type="monotone"
                dataKey="acumulado"
                stroke={colores.serie}
                strokeWidth={2}
                fill={`url(#${idRelleno})`}
                activeDot={{ r: 4 }}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </Tarjeta>
  );
}

function TendenciaAprobadas({ avance }: { avance: AvanceResponse }) {
  return (
    <CurvaAcumulada
      titulo="Fichas aprobadas en el tiempo"
      subtitulo="Acumulado por fecha de campo"
      puntos={avance.tendencia}
      detalle="aprobadas acum."
      idRelleno="relleno-aprobadas"
    />
  );
}

// ── Sección de avance ─────────────────────────────────────────────────────────

/** Avance del monitoreo de un proyecto: los mismos datos que el tablero de Informes. */
export function PanoramaAvance() {
  const [proyectos, setProyectos] = useState<{ id: string; nombre: string }[]>([]);
  const [proyectoId, setProyectoId] = useState('');
  const [avance, setAvance] = useState<AvanceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelado = false;
    informesService
      .listarProyectos()
      .then((lista) => {
        if (cancelado) return;
        setProyectos(lista);
        if (lista.length > 0) setProyectoId(lista[0].id);
        else setLoading(false);
      })
      .catch((e) => {
        if (cancelado) return;
        setError(getErrorMessage(e));
        setLoading(false);
      });
    return () => {
      cancelado = true;
    };
  }, []);

  useEffect(() => {
    if (!proyectoId) return;
    let cancelado = false;
    informesService
      .obtenerAvance(proyectoId)
      .then((res) => {
        if (cancelado) return;
        setAvance(res);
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

  const totales = avance?.totales;
  const sinProgramacion = !totales || totales.programado === 0;
  const hrefInformes = enEspacio(proyectoId ? `/informes?proyecto_id=${proyectoId}` : '/informes');

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-0.5">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-400 dark:text-[#3d5a72]">
          Avance del monitoreo
        </h2>
        <div className="flex items-center gap-3">
          {proyectos.length > 1 && (
            <select
              aria-label="Proyecto"
              value={proyectoId}
              onChange={(e) => {
                setLoading(true);
                setProyectoId(e.target.value);
              }}
              className="max-w-[260px] rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#0e1c2f] px-2.5 py-1.5 text-[12px] text-gray-700 dark:text-[#8ab4cc]"
            >
              {proyectos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
          )}
          <Link
            href={hrefInformes}
            className="flex items-center gap-1 text-[11px] font-medium text-[#185FA5] dark:text-[#5ba3d9] hover:gap-1.5 transition-all"
          >
            Ver informes <IconArrowRight size={11} />
          </Link>
        </div>
      </div>

      {loading ? (
        <Esqueleto />
      ) : error ? (
        <div className="rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-950/20 px-4 py-4 text-[12px] text-red-700 dark:text-red-400">
          {error}
        </div>
      ) : sinProgramacion || !avance ? (
        <div className="rounded-2xl border border-dashed border-black/[0.12] dark:border-white/[0.1] px-5 py-8 text-center text-[12.5px] text-gray-500 dark:text-[#5b7a8e]">
          {proyectos.length === 0
            ? 'Aún no hay proyectos en este espacio.'
            : 'Este proyecto todavía no tiene evaluaciones programadas. Prográmalas en Informes para ver aquí su avance.'}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Indicador etiqueta="Avance general" valor={`${avance.totales.porcentajeAvanceGeneral}%`} icono={<IconTrendingUp size={18} />} />
            <Indicador etiqueta="Evaluaciones programadas" valor={avance.totales.programado} icono={<IconClipboardList size={18} />} />
            <Indicador etiqueta="Observadas" valor={avance.totales.observadas} icono={<IconAlertTriangle size={18} />} />
            <Indicador etiqueta="Por iniciar" valor={avance.totales.restante} icono={<IconClockHour4 size={18} />} />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            <AvancePorAgente avance={avance} />
            <EstadoFichas avance={avance} />
          </div>
          <TendenciaAprobadas avance={avance} />
        </div>
      )}
    </section>
  );
}

// ── Inventario de equipos ─────────────────────────────────────────────────────

/** Inventario activo por estado de calibración, junto al aviso de alertas sin leer. */
export function InventarioCalibracion() {
  const { resumen, loading } = useResumenCalibracion();
  const colores = useColoresGrafico();

  const segmentos: Segmento[] = [
    { nombre: 'Vigentes', valor: resumen?.vigente ?? 0, color: COLOR.aprobado },
    { nombre: 'Por vencer', valor: resumen?.por_vencer ?? 0, color: COLOR.porVencer },
    { nombre: 'Vencidos', valor: resumen?.vencida ?? 0, color: COLOR.vencido },
    { nombre: 'Sin certificado', valor: resumen?.sin_certificado ?? 0, color: colores.neutro },
  ];

  return (
    <Tarjeta titulo="Inventario de equipos" subtitulo="Equipos activos por estado de calibración" icono={<IconCircleCheck size={16} />}>
      {loading ? (
        <div className="h-[168px] animate-pulse rounded-xl bg-gray-100 dark:bg-white/[0.05]" />
      ) : !resumen || resumen.total === 0 ? (
        <p className="py-6 text-center text-[12px] text-gray-400 dark:text-[#5b7a8e]">Aún no hay equipos registrados.</p>
      ) : (
        <DonaEstados segmentos={segmentos} total={resumen.total} unidad="equipos" />
      )}
    </Tarjeta>
  );
}
