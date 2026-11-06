'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  IconArrowRight,
  IconBell,
  IconCircleCheck,
  IconClipboardList,
  IconClockHour4,
  IconTarget,
  IconTrendingUp,
  IconUsers,
} from '@tabler/icons-react';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';
import {
  completadasDe,
  fmtDiaMes,
  sumarDias,
  type AvanceMonitorista,
  type EstadoMonitorista,
  type Pendiente,
  type Plazo,
  type ProyeccionCierre,
} from '@/modules/informes/resumen-proyecto';
import type { AvanceResponse } from '@/modules/informes/informes.types';
import { CajaTooltip, COLOR, Tarjeta, useColoresGrafico } from './PanoramaProyecto';

/** Los que caben junto a la curva; el resto se ve con "Ver todo". */
const MAX_PENDIENTES = 5;
/** Parte del eje que debe separar dos fechas para que sus etiquetas no se pisen. */
const SEPARACION_MINIMA_ETIQUETAS = 0.1;

const ICONO_PENDIENTE: Record<Pendiente['tipo'], React.ReactNode> = {
  ficha: <IconClipboardList size={15} />,
  agente: <IconTarget size={15} />,
  revision: <IconClockHour4 size={15} />,
  persona: <IconUsers size={15} />,
};

const ESTILO_NIVEL: Record<Pendiente['nivel'], { icono: string; texto: string; etiqueta: string }> = {
  alto: {
    icono: 'bg-orange-50 dark:bg-orange-950/30 text-orange-700 dark:text-orange-300',
    texto: 'text-orange-700 dark:text-orange-300',
    etiqueta: 'Alto',
  },
  medio: {
    icono: 'bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300',
    texto: 'text-amber-800 dark:text-amber-300',
    etiqueta: 'Medio',
  },
};

function EnlaceAccion({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-[#185FA5] dark:text-[#5ba3d9] hover:gap-1.5 transition-all"
    >
      {children} <IconArrowRight size={11} />
    </Link>
  );
}

// ── Requiere atención ─────────────────────────────────────────────────────────

export function PanelAtencion({
  pendientes,
  hrefTodo,
  conCampo,
}: {
  pendientes: Pendiente[];
  hrefTodo: string;
  /** Sin el módulo de campo, sus enlaces llevarían a una página que este rol no puede abrir. */
  conCampo: boolean;
}) {
  const visibles = pendientes.slice(0, MAX_PENDIENTES);
  const total = pendientes.length;
  return (
    <Tarjeta
      id="atencion"
      titulo="Requiere atención"
      subtitulo={total === 0 ? 'Nada pendiente en este proyecto' : `${total} ${total === 1 ? 'pendiente' : 'pendientes'}, de lo más urgente a lo menos urgente`}
      icono={<IconBell size={16} />}
      accion={total > MAX_PENDIENTES ? <EnlaceAccion href={hrefTodo}>Ver todo</EnlaceAccion> : undefined}
      className="h-full scroll-mt-24"
      sinRelleno
    >
      {total === 0 ? (
        <p className="flex flex-1 items-center justify-center gap-2 py-8 text-[13px] text-emerald-700 dark:text-emerald-400">
          <IconCircleCheck size={16} />
          Todo al día
        </p>
      ) : (
        visibles.map((p, i) => {
          const estilo = ESTILO_NIVEL[p.nivel];
          const visible = conCampo || !p.href.startsWith('/campo');
          return (
            <div
              key={p.clave}
              className={`flex flex-1 flex-wrap items-center gap-x-3 gap-y-1.5 px-5 py-2.5 hover:bg-black/[0.02] dark:hover:bg-white/[0.03] ${
                i > 0 ? 'border-t border-black/[0.06] dark:border-white/[0.06]' : ''
              }`}
            >
              <span className={`flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg ${estilo.icono}`}>
                {ICONO_PENDIENTE[p.tipo]}
              </span>
              <div className="min-w-[200px] flex-1">
                <p className="text-[13px] font-semibold leading-snug text-[#0B2341] dark:text-[#d7e4ef]">{p.titulo}</p>
                <p className="text-[12px] text-gray-500 dark:text-[#7a9ab5]">{p.detalle}</p>
              </div>
              <span className={`w-11 shrink-0 text-[11px] font-semibold ${estilo.texto}`}>{estilo.etiqueta}</span>
              {visible && <EnlaceAccion href={enEspacio(p.href)}>{p.accion}</EnlaceAccion>}
            </div>
          );
        })
      )}
    </Tarjeta>
  );
}

// ── Plan frente a real ────────────────────────────────────────────────────────

interface PuntoCurva {
  dia: number;
  real?: number;
  plan?: number;
  proyeccion?: number;
}

function diasDesde(inicio: Date, fecha: Date): number {
  return Math.round((fecha.getTime() - inicio.getTime()) / 86_400_000);
}

function puntosDeCurva(avance: AvanceResponse, plazo: Plazo, proyeccion: ProyeccionCierre | null): PuntoCurva[] {
  const puntos = new Map<number, PuntoCurva>();
  const fijar = (dia: number, valores: Omit<PuntoCurva, 'dia'>) => {
    puntos.set(dia, { ...puntos.get(dia), ...valores, dia });
  };

  const { programado } = avance.totales;
  const { diaHoy } = plazo;
  const completadas = completadasDe(avance);

  fijar(0, { real: 0, plan: 0 });
  for (const t of avance.tendenciaCompletadas) {
    // Fichas con fecha fuera del plazo: se acumulan en el extremo más cercano de la curva.
    const dia = diasDesde(plazo.inicio, new Date(`${t.fecha.slice(0, 10)}T00:00:00`));
    fijar(Math.min(diaHoy, Math.max(0, dia)), { real: Math.min(t.acumulado, completadas) });
  }
  fijar(diaHoy, { real: completadas });
  fijar(plazo.diasTotales, { plan: programado });
  if (proyeccion) {
    fijar(diaHoy, { proyeccion: completadas });
    fijar(diasDesde(plazo.inicio, proyeccion.fecha), { proyeccion: programado });
  }
  return [...puntos.values()].sort((a, b) => a.dia - b.dia);
}

interface TooltipCurvaProps {
  active?: boolean;
  payload?: Array<{ payload?: PuntoCurva }>;
  inicio: Date;
}

function TooltipCurva({ active, payload, inicio }: TooltipCurvaProps) {
  const p = payload?.[0]?.payload;
  if (!active || !p) return null;
  const valor = p.real ?? p.proyeccion ?? p.plan ?? 0;
  const detalle = p.real !== undefined ? 'completadas' : p.proyeccion !== undefined ? 'proyectadas' : 'en el plan';
  return <CajaTooltip titulo={fmtDiaMes(sumarDias(inicio, p.dia))} valor={valor} detalle={detalle} />;
}

function Leyenda({ muestra, texto }: { muestra: React.ReactNode; texto: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {muestra}
      {texto}
    </span>
  );
}

export function PlanFrenteReal({
  avance,
  plazo,
  proyeccion,
}: {
  avance: AvanceResponse;
  plazo: Plazo;
  proyeccion: ProyeccionCierre | null;
}) {
  const colores = useColoresGrafico();
  const puntos = useMemo(() => puntosDeCurva(avance, plazo, proyeccion), [avance, plazo, proyeccion]);
  const { diaHoy } = plazo;
  const ultimoDia = puntos.at(-1)?.dia ?? plazo.diasTotales;

  // Las etiquetas muy juntas se pisan: gana la primera fecha importante de la lista.
  const marcas = [0, diaHoy, ultimoDia, plazo.diasTotales].reduce<number[]>((acc, dia) => {
    const lejos = acc.every((m) => Math.abs(m - dia) >= ultimoDia * SEPARACION_MINIMA_ETIQUETAS);
    return lejos ? [...acc, dia] : acc;
  }, []);

  return (
    <Tarjeta
      titulo="Plan frente a real"
      subtitulo="Evaluaciones completadas, acumulado por fecha"
      icono={<IconTrendingUp size={16} />}
      className="h-full"
    >
      <div className="h-[220px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={puntos} margin={{ top: 18, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke={colores.rejilla} />
            <XAxis
              dataKey="dia"
              type="number"
              domain={[0, ultimoDia]}
              ticks={marcas}
              interval={0}
              tickFormatter={(dia: number) => fmtDiaMes(sumarDias(plazo.inicio, dia))}
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 11, fill: colores.eje }}
            />
            <YAxis
              width={32}
              allowDecimals={false}
              domain={[0, avance.totales.programado]}
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 11, fill: colores.eje }}
            />
            <Tooltip cursor={{ stroke: colores.eje, strokeWidth: 1 }} content={<TooltipCurva inicio={plazo.inicio} />} />
            <ReferenceLine
              x={diaHoy}
              stroke={colores.eje}
              strokeDasharray="2 3"
              label={{ value: 'Hoy', position: 'top', fontSize: 11, fontWeight: 600, fill: colores.eje }}
            />
            <Area
              dataKey="real"
              type="linear"
              stroke={colores.serie}
              strokeWidth={2.5}
              fill={colores.serie}
              fillOpacity={0.1}
              connectNulls
              dot={false}
              activeDot={{ r: 4 }}
              isAnimationActive={false}
            />
            <Line dataKey="plan" type="linear" stroke={colores.neutro} strokeWidth={2} connectNulls dot={false} isAnimationActive={false} />
            <Line
              dataKey="proyeccion"
              type="linear"
              stroke={COLOR.observado}
              strokeWidth={2}
              strokeDasharray="5 4"
              connectNulls
              dot={false}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-gray-500 dark:text-[#7a9ab5]">
        <Leyenda texto="Real" muestra={<span className="h-[3px] w-3.5 rounded-sm" style={{ background: colores.serie }} />} />
        <Leyenda texto="Plan" muestra={<span className="h-0.5 w-3.5" style={{ background: colores.neutro }} />} />
        {proyeccion && (
          <Leyenda texto="Proyección" muestra={<span className="w-3.5 border-t-2 border-dashed" style={{ borderColor: COLOR.observado }} />} />
        )}
      </div>
    </Tarjeta>
  );
}

// ── Equipo en campo ───────────────────────────────────────────────────────────

const ESTADO_MONITORISTA: Record<EstadoMonitorista, { etiqueta: string; texto: string; barra: 'serie' | 'aprobado' | 'vencido' }> = {
  retrasado: { etiqueta: 'Retrasado', texto: 'font-semibold text-red-700 dark:text-red-300', barra: 'vencido' },
  en_progreso: { etiqueta: 'En progreso', texto: 'text-gray-500 dark:text-[#7a9ab5]', barra: 'serie' },
  completado: { etiqueta: 'Completado', texto: 'font-semibold text-emerald-700 dark:text-emerald-400', barra: 'aprobado' },
};

export function EquipoEnCampo({
  monitoristas,
  esperado,
  conCampo,
}: {
  monitoristas: AvanceMonitorista[];
  esperado: number;
  conCampo: boolean;
}) {
  const colores = useColoresGrafico();
  const colorBarra = { serie: colores.serie, aprobado: COLOR.aprobado, vencido: COLOR.vencido };
  return (
    <section>
      <h2 className="mb-3 px-0.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-400 dark:text-[#3d5a72]">
        Equipo en campo
      </h2>
      <Tarjeta
        titulo="Avance por monitorista"
        subtitulo={`Fichas completadas. La marca indica el ${esperado}% esperado hoy`}
        icono={<IconUsers size={16} />}
        accion={conCampo ? <EnlaceAccion href={enEspacio('/campo/seguimiento')}>Ver equipo</EnlaceAccion> : undefined}
      >
        <div className="grid grid-cols-1 gap-x-10 gap-y-3.5 lg:grid-cols-2">
          {monitoristas.map((m) => {
            const estado = ESTADO_MONITORISTA[m.estado];
            return (
              <div key={m.personalId} className="flex items-center gap-2.5">
                <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full bg-[#185FA5]/10 dark:bg-[#185FA5]/20 text-[11px] font-semibold text-[#185FA5] dark:text-[#5ba3d9]">
                  {m.iniciales}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[12px] font-semibold text-[#0B2341] dark:text-[#d7e4ef]">{m.nombre}</span>
                    <span className={`shrink-0 text-[11px] ${estado.texto}`}>{estado.etiqueta}</span>
                  </div>
                  <div className="relative mt-1.5 h-1.5 rounded-full bg-[#EEF2F7] dark:bg-white/[0.08]">
                    <div className="h-full rounded-full" style={{ width: `${m.porcentaje}%`, background: colorBarra[estado.barra] }} />
                    <div className="absolute -top-[3px] h-3 w-0.5 bg-[#0B2341] dark:bg-white" style={{ left: `${esperado}%` }} />
                  </div>
                </div>
                <span className="w-9 shrink-0 text-right text-[12px] font-semibold tabular-nums text-[#0B2341] dark:text-[#d7e4ef]">
                  {m.porcentaje}%
                </span>
              </div>
            );
          })}
        </div>
      </Tarjeta>
    </section>
  );
}
