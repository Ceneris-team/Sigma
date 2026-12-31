'use client';

import { useMemo } from 'react';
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
  IconCalendarEvent,
  IconChartBar,
  IconChartDonut,
  IconClipboardList,
  IconClockHour4,
  IconTrendingUp,
} from '@tabler/icons-react';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';
import type { AvanceResponse } from '@/modules/informes/informes.types';
import {
  avanceDeMonitoristas,
  calcularPlazo,
  completadasDe,
  construirPendientes,
  diasTranscurridos,
  fmtDiaMes,
  proyectarCierre,
  type ResumenProyecto,
} from '@/modules/informes/resumen-proyecto';
import { useTheme } from '@/modules/theme/ThemeContext';
import { EquipoEnCampo, PanelAtencion, PlanFrenteReal } from './PanelesSeguimiento';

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
    serieClara: claro ? '#5ba3d9' : '#8cc4ec',
    pista: claro ? '#EEF2F7' : 'rgba(255,255,255,0.06)',
    rejilla: claro ? '#EDF0F4' : 'rgba(255,255,255,0.06)',
    eje: claro ? '#6B7280' : '#7a9ab5',
    neutro: claro ? COLOR.neutro : COLOR.neutroOscuro,
  };
}

function fmtFecha(fecha: string | number | undefined, mes: 'short' | 'long' = 'short'): string {
  if (fecha == null) return '';
  const d = new Date(`${fecha}T12:00:00`);
  if (Number.isNaN(d.getTime())) return String(fecha);
  return d.toLocaleDateString('es-PE', { day: '2-digit', month: mes });
}

// ── Piezas comunes ────────────────────────────────────────────────────────────

export function Tarjeta({
  id,
  titulo,
  subtitulo,
  icono,
  accion,
  children,
  className = '',
  sinRelleno = false,
}: {
  id?: string;
  titulo: string;
  subtitulo?: string;
  icono: React.ReactNode;
  /** Enlace a la derecha del título. */
  accion?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  /** Sin márgenes interiores, para listas con filas de borde a borde. */
  sinRelleno?: boolean;
}) {
  return (
    <div id={id} className={`flex flex-col bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(11,35,65,0.04)] ${className}`}>
      <div className="flex items-center gap-2.5 px-5 py-3 border-b border-black/[0.06] dark:border-white/[0.06]">
        <div className="w-8 h-8 shrink-0 rounded-lg bg-blue-50 dark:bg-blue-950/40 flex items-center justify-center text-[var(--lg-primary)]">
          {icono}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-gray-700 dark:text-project-muted">{titulo}</p>
          {subtitulo && <p className="text-[11px] text-gray-500 dark:text-project-muted">{subtitulo}</p>}
        </div>
        {accion}
      </div>
      <div className={sinRelleno ? 'flex flex-1 flex-col' : 'flex-1 px-5 py-4'}>{children}</div>
    </div>
  );
}

export function CajaTooltip({ titulo, valor, detalle }: { titulo: string; valor: string | number; detalle: string }) {
  return (
    <div className="rounded-lg border border-gray-200 dark:border-white/10 bg-white dark:bg-project-panel px-3 py-2 shadow-[0_8px_24px_rgba(15,23,42,0.12)]">
      <p className="text-[10px] uppercase tracking-wide text-gray-400 dark:text-project-muted">{titulo}</p>
      <p className="mt-0.5 flex items-baseline gap-1 text-[15px] font-bold text-gray-800 dark:text-project-label tabular-nums">
        {valor}
        <span className="text-[10px] font-medium text-gray-500 dark:text-project-muted">{detalle}</span>
      </p>
    </div>
  );
}

export interface Segmento {
  nombre: string;
  valor: number;
  color: string;
  /** Aviso corto junto al nombre. */
  nota?: string;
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
export function DonaEstados({
  segmentos,
  total,
  unidad,
  pie,
}: {
  segmentos: Segmento[];
  total: number;
  unidad: string;
  /** Línea aclaratoria bajo la leyenda. */
  pie?: string;
}) {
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
          <span className="mt-1 text-[10.5px] text-gray-400 dark:text-project-muted">{unidad}</span>
        </div>
      </div>
      <div className="w-full flex-1">
        <ul className="space-y-2">
          {segmentos.map((s) => (
            <li key={s.nombre} className="flex items-center justify-between gap-3 text-[12px]">
              <span className="flex items-center gap-2 text-gray-600 dark:text-project-muted">
                <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: s.color }} />
                {s.nombre}
                {s.nota && <span className="text-[10px] font-semibold text-orange-700 dark:text-orange-300">{s.nota}</span>}
              </span>
              <span className="font-semibold text-gray-800 dark:text-project-label tabular-nums">{s.valor}</span>
            </li>
          ))}
        </ul>
        {pie && (
          <p className="mt-2.5 border-t border-black/[0.06] dark:border-white/[0.06] pt-2 text-[11px] text-gray-500 dark:text-project-muted">
            {pie}
          </p>
        )}
      </div>
    </div>
  );
}

export function Indicador({
  etiqueta,
  valor,
  icono,
  detalle,
  alerta = false,
  children,
}: {
  etiqueta: string;
  valor: number | string;
  icono: React.ReactNode;
  /** Línea bajo la etiqueta que da contexto a la cifra. */
  detalle?: string;
  /** Pinta el detalle como aviso. */
  alerta?: boolean;
  /** Gráfico pequeño entre la etiqueta y el detalle. */
  children?: React.ReactNode;
}) {
  return (
    <div
      className={`flex gap-3 rounded-2xl border border-black/[0.07] dark:border-white/[0.07] bg-white dark:bg-project-panel px-4 py-3.5 shadow-[0_1px_2px_rgba(11,35,65,0.04)] ${
        detalle ? 'items-start' : 'items-center'
      }`}
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--lg-primary-fixed)] text-[var(--lg-primary)]">
        {icono}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[22px] font-bold leading-none text-[#0B2341] dark:text-white tabular-nums">{valor}</p>
        <p className="mt-1 text-[11px] text-gray-500 dark:text-project-muted">{etiqueta}</p>
        {children}
        {detalle && (
          <p className={`mt-1 text-[11px] font-semibold ${alerta ? 'text-orange-700 dark:text-orange-300' : 'text-gray-500 dark:text-project-muted'}`}>
            {detalle}
          </p>
        )}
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
  id: string;
  nombre: string;
  programado: number;
  completadas: number;
  porcentaje: number;
  etapas: { titulo: string; valor: number; color: string }[];
}

function AvancePorAgente({ avance }: { avance: AvanceResponse }) {
  const colores = useColoresGrafico();
  // Primero los más atrasados: es lo que hay que atender.
  const filas = useMemo<FilaAgente[]>(
    () =>
      avance.agentes
        .map((a) => {
          const { aprobadas, porRevisar, enBorrador, observadas, porIniciar } = a.evaluaciones;
          const completadas = aprobadas + porRevisar;
          return {
            id: a.agenteId,
            nombre: a.agenteNombre,
            programado: a.programado,
            completadas,
            porcentaje: Math.round((completadas / a.programado) * 100),
            etapas: [
              { titulo: 'completadas', valor: completadas, color: COLOR.aprobado },
              { titulo: 'en borrador', valor: enBorrador, color: colores.serie },
              { titulo: 'observadas', valor: observadas, color: COLOR.observado },
              { titulo: 'por iniciar', valor: porIniciar, color: colores.neutro },
            ].filter((e) => e.valor > 0),
          };
        })
        .sort((a, b) => a.porcentaje - b.porcentaje || a.nombre.localeCompare(b.nombre)),
    [avance, colores.serie, colores.neutro],
  );
  const visibles = filas.slice(0, MAX_AGENTES);
  const ocultos = filas.length - visibles.length;
  const leyenda = [
    { nombre: 'Completadas', color: COLOR.aprobado },
    { nombre: 'Borrador', color: colores.serie },
    { nombre: 'Observadas', color: COLOR.observado },
    { nombre: 'Por iniciar', color: colores.neutro },
  ];

  return (
    <Tarjeta
      titulo="Avance por agente"
      subtitulo={ocultos > 0 ? `Los ${MAX_AGENTES} más atrasados de ${filas.length}` : 'Del más atrasado al más avanzado'}
      icono={<IconChartBar size={16} />}
      className="h-full"
    >
      <div className="space-y-3">
        {visibles.map((f) => (
          <div key={f.id} className="flex items-center gap-2.5">
            <span className="w-[130px] shrink-0 truncate text-right text-[11px] text-gray-500 dark:text-project-muted" title={f.nombre}>
              {f.nombre}
            </span>
            <div className="flex h-3 min-w-0 flex-1 gap-0.5 overflow-hidden rounded">
              {f.etapas.map((e) => (
                <div key={e.titulo} title={`${e.valor} ${e.titulo}`} style={{ flex: `${e.valor} 1 0`, background: e.color }} />
              ))}
            </div>
            <span
              className={`w-12 shrink-0 text-right text-[11px] font-semibold tabular-nums ${
                f.completadas === 0
                  ? 'text-red-700 dark:text-red-300'
                  : f.porcentaje >= 100
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-gray-600 dark:text-project-label'
              }`}
            >
              {f.completadas} de {f.programado}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-x-3.5 gap-y-1 text-[11px] text-gray-500 dark:text-project-muted">
        {leyenda.map((l) => (
          <span key={l.nombre} className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm" style={{ background: l.color }} />
            {l.nombre}
          </span>
        ))}
      </div>
    </Tarjeta>
  );
}

function EstadoEvaluaciones({ avance }: { avance: AvanceResponse }) {
  const colores = useColoresGrafico();
  const { programado, evaluaciones } = avance.totales;
  const { porRevisar } = avance.pendientes;
  const espera = porRevisar.cantidad > 0 && porRevisar.desde ? diasTranscurridos(porRevisar.desde) : 0;
  const segmentos: Segmento[] = [
    { nombre: 'Aprobadas', valor: evaluaciones.aprobadas, color: COLOR.aprobado },
    {
      nombre: 'Por revisar',
      valor: evaluaciones.porRevisar,
      color: colores.serieClara,
      nota: espera > 0 ? `mayor espera: ${espera} ${espera === 1 ? 'día' : 'días'}` : undefined,
    },
    { nombre: 'En borrador', valor: evaluaciones.enBorrador, color: colores.serie },
    { nombre: 'Observadas', valor: evaluaciones.observadas, color: COLOR.observado },
    { nombre: 'Por iniciar', valor: evaluaciones.porIniciar, color: colores.neutro },
  ];
  const extras = evaluaciones.fueraDePrograma;
  return (
    <Tarjeta
      titulo="Estado de las evaluaciones"
      subtitulo="Dónde está cada evaluación programada"
      icono={<IconChartDonut size={16} />}
      className="h-full"
    >
      <DonaEstados
        segmentos={segmentos}
        total={programado}
        unidad="evaluaciones"
        pie={extras > 0 ? `Además, ${extras} ${extras === 1 ? 'ficha' : 'fichas'} fuera de lo programado` : undefined}
      />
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
        <p className="py-6 text-center text-[12px] text-gray-400 dark:text-project-muted">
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

// ── Sección de avance ─────────────────────────────────────────────────────────

/** Compara el avance completado con el que corresponde a la fecha. */
function EstadoFrenteAlPlan({ completado, esperado }: { completado: number; esperado: number }) {
  const diferencia = esperado - completado;
  const atrasado = diferencia > 0;
  const texto = atrasado ? `${diferencia} ${diferencia === 1 ? 'punto' : 'puntos'} bajo el plan` : 'Al día con el plan';
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
        atrasado
          ? 'bg-orange-50 dark:bg-orange-950/30 text-orange-700 dark:text-orange-300'
          : 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400'
      }`}
    >
      {atrasado ? <IconAlertTriangle size={13} /> : <IconTrendingUp size={13} />}
      {texto}
    </span>
  );
}

/** Texto del indicador de plazo: el cierre puede estar por venir o ya haber pasado. */
function textoCierre(diasRestantes: number): string {
  if (diasRestantes === 0) return 'Cierra hoy';
  if (diasRestantes > 0) return `${diasRestantes} ${diasRestantes === 1 ? 'día' : 'días'}`;
  const vencidos = -diasRestantes;
  return `-${vencidos} ${vencidos === 1 ? 'día' : 'días'}`;
}

/** AVANCE DEL MONITOREO de un proyecto frente a su plan, con lo que hay que atender. */
export function PanoramaAvance({ resumen, conCampo }: { resumen: ResumenProyecto; conCampo: boolean }) {
  const { proyectos, proyectoId, elegirProyecto, avance, monitoristas, loading, error } = resumen;

  const totales = avance?.totales;
  const sinProgramacion = !totales || totales.programado === 0;
  const hrefInformes = enEspacio(proyectoId ? `/informes?proyecto_id=${proyectoId}` : '/informes');

  const proyecto = avance?.proyecto;
  const plazo = useMemo(() => (proyecto ? calcularPlazo(proyecto.fechaInicio, proyecto.fechaFin) : null), [proyecto]);
  const completadas = avance ? completadasDe(avance) : 0;
  const proyeccion = useMemo(
    () => (plazo && totales ? proyectarCierre(plazo, completadas, totales.programado) : null),
    [plazo, completadas, totales],
  );
  const pendientes = useMemo(() => (avance ? construirPendientes(avance, monitoristas) : []), [avance, monitoristas]);
  const equipo = useMemo(
    () => (plazo ? avanceDeMonitoristas(monitoristas, plazo.esperado) : []),
    [monitoristas, plazo],
  );
  const conDatos = !loading && !error && !sinProgramacion && avance !== null && plazo !== null;

  return (
    <>
    <section className="motion-safe:animate-fade-in-up motion-safe:[animation-delay:230ms]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="text-xs font-bold tracking-[0.14em] text-gray-900 dark:text-slate-300">
            AVANCE DEL MONITOREO
          </h2>
          {conDatos && (
            <span className="text-[12px] text-gray-500 dark:text-project-muted">
              Día {plazo.diaActual} de {plazo.diasTotales}
            </span>
          )}
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          {conDatos && <EstadoFrenteAlPlan completado={totales.porcentajeCompletado} esperado={plazo.esperado} />}
          {proyectos.length > 0 && (
            <select
              aria-label="Proyecto"
              value={proyectoId}
              onChange={(e) => elegirProyecto(e.target.value)}
              className="min-w-0 max-w-full sm:max-w-[260px] rounded-lg border border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[var(--lg-surface)] px-3 min-h-10 text-sm text-gray-700 dark:text-slate-200"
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
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[var(--lg-primary)] px-4 text-sm font-semibold text-[var(--lg-on-primary)] hover:brightness-110 focus-visible:outline-offset-4"
          >
            Ver informes <IconArrowRight size={16} />
          </Link>
        </div>
      </div>

      {loading ? (
        <Esqueleto />
      ) : error ? (
        <div className="rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-950/20 px-4 py-4 text-[12px] text-red-700 dark:text-red-400">
          {error}
        </div>
      ) : !conDatos ? (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-14 text-center dark:border-white/10 dark:bg-white/[0.035]">
          <IconCalendarEvent size={64} stroke={1.5} className="rounded-2xl bg-[var(--lg-primary-fixed)] p-3 text-[var(--lg-primary)]" aria-hidden />
          <div>
            <p className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {proyectos.length === 0
                ? 'Aún no hay proyectos en este espacio.'
                : 'Este proyecto todavía no tiene evaluaciones programadas.'}
            </p>
            {proyectos.length > 0 && (
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Prográmalas en Informes para ver aquí su avance.</p>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Indicador
              etiqueta="Avance completado"
              valor={`${totales.porcentajeCompletado}%`}
              icono={<IconTrendingUp size={18} />}
              detalle={`Plan a hoy: ${plazo.esperado}%`}
              alerta={totales.porcentajeCompletado < plazo.esperado}
            >
              <div className="relative mt-2 h-1.5 rounded-full bg-[#EEF2F7] dark:bg-white/[0.08]">
                <div className="h-full rounded-full" style={{ width: `${totales.porcentajeCompletado}%`, background: COLOR.aprobado }} />
                <div className="absolute -top-[3px] h-3 w-0.5 bg-[#0B2341] dark:bg-white" style={{ left: `${plazo.esperado}%` }} />
              </div>
            </Indicador>
            <Indicador
              etiqueta="Evaluaciones completadas"
              valor={`${completadas} de ${totales.programado}`}
              icono={<IconClipboardList size={18} />}
              detalle={`${totales.programado - totales.evaluaciones.porIniciar} iniciadas · ${totales.evaluaciones.porIniciar} por iniciar`}
            />
            <Indicador
              etiqueta="Observadas"
              valor={avance.pendientes.observadas.length}
              icono={<IconAlertTriangle size={18} />}
              detalle={avance.pendientes.observadas.length > 0 ? 'Sin corregir' : 'Ninguna por corregir'}
              alerta={avance.pendientes.observadas.length > 0}
            />
            <Indicador
              etiqueta={`Para el cierre, ${fmtDiaMes(plazo.fin)}`}
              valor={textoCierre(plazo.diasRestantes)}
              icono={<IconClockHour4 size={18} />}
              detalle={proyeccion ? `Al ritmo actual: ${fmtDiaMes(proyeccion.fecha)}` : 'Sin proyección aún'}
              alerta={proyeccion !== null && proyeccion.desvio > 0}
            />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_1fr] gap-4">
            <PanelAtencion pendientes={pendientes} hrefTodo={hrefInformes} conCampo={conCampo} />
            <PlanFrenteReal avance={avance} plazo={plazo} proyeccion={proyeccion} />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <AvancePorAgente avance={avance} />
            <EstadoEvaluaciones avance={avance} />
          </div>
        </div>
      )}
    </section>
    {conDatos && equipo.length > 0 && <EquipoEnCampo monitoristas={equipo} esperado={plazo.esperado} conCampo={conCampo} />}
    </>
  );
}
