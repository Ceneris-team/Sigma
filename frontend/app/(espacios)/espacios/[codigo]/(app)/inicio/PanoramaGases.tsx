'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Bar, BarChart, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  IconAlarm,
  IconArrowRight,
  IconBuildingBroadcastTower,
  IconCalendarExclamation,
  IconChartBar,
  IconCircleCheck,
  IconClockExclamation,
} from '@tabler/icons-react';
import { ApiError } from '@/lib/api';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';
import { obtenerFlota, obtenerResumen, type DetectorFlota, type FlotaGases } from '@/modules/monitoreo/analisis-datos.api';
import {
  CajaTooltip,
  COLOR,
  DonaEstados,
  Esqueleto,
  Indicador,
  Tarjeta,
  useColoresGrafico,
  type Segmento,
} from './PanoramaProyecto';

/** Tope del endpoint de flota, contando el último día medido. */
const DIAS_PERIODO = 31;
const MAX_DETECTORES = 8;
/** Igual que la dona vecina, para que ambas tarjetas terminen a la misma altura. */
const ALTO_MINIMO = 168;

function diasAntes(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
}

function fmtDia(fecha: string): string {
  return new Date(`${fecha}T12:00:00`).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' });
}

interface TooltipDetectorProps {
  active?: boolean;
  payload?: Array<{ payload?: DetectorFlota }>;
}

function TooltipDetector({ active, payload }: TooltipDetectorProps) {
  const d = payload?.[0]?.payload;
  if (!active || !d) return null;
  return <CajaTooltip titulo={d.equipo} valor={d.alarmas} detalle={`alarmas · ${d.gases.join(', ')}`} />;
}

function AlarmasPorDetector({ equipos }: { equipos: DetectorFlota[] }) {
  const colores = useColoresGrafico();
  const conAlarmas = useMemo(
    () => equipos.filter((e) => e.alarmas > 0).sort((a, b) => b.alarmas - a.alarmas || a.equipo.localeCompare(b.equipo)),
    [equipos],
  );
  const visibles = conAlarmas.slice(0, MAX_DETECTORES);

  return (
    <Tarjeta
      titulo="Alarmas por detector"
      subtitulo={conAlarmas.length > MAX_DETECTORES ? `Los ${MAX_DETECTORES} con más alarmas de ${conAlarmas.length}` : 'De mayor a menor'}
      icono={<IconChartBar size={16} />}
      className="h-full"
    >
      {visibles.length === 0 ? (
        <p className="flex items-center justify-center gap-2 py-6 text-[12px] text-green-600 dark:text-green-400">
          <IconCircleCheck size={16} />
          Sin alarmas en el periodo
        </p>
      ) : (
        <div style={{ height: Math.max(ALTO_MINIMO, visibles.length * 30 + 8) }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={visibles} layout="vertical" margin={{ top: 4, right: 40, bottom: 4, left: 0 }} barCategoryGap={8}>
              <XAxis type="number" hide allowDecimals={false} />
              <YAxis
                type="category"
                dataKey="equipo"
                width={120}
                axisLine={false}
                tickLine={false}
                interval={0}
                tick={{ fontSize: 11, fill: colores.eje }}
              />
              <Tooltip cursor={false} content={<TooltipDetector />} />
              <Bar dataKey="alarmas" fill={colores.serie} radius={4} maxBarSize={12} isAnimationActive={false}>
                <LabelList dataKey="alarmas" position="right" style={{ fontSize: 11, fontWeight: 600, fill: colores.eje }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Tarjeta>
  );
}

function CalibracionDetectores({ equipos }: { equipos: DetectorFlota[] }) {
  const colores = useColoresGrafico();
  const cuenta = (estado: DetectorFlota['estadoCalibracion']) => equipos.filter((e) => e.estadoCalibracion === estado).length;
  const segmentos: Segmento[] = [
    { nombre: 'Vigentes', valor: cuenta('vigente'), color: COLOR.aprobado },
    { nombre: 'Por vencer', valor: cuenta('por_vencer'), color: COLOR.porVencer },
    { nombre: 'Vencidos', valor: cuenta('vencida'), color: COLOR.vencido },
    { nombre: 'Sin certificado', valor: cuenta('sin_certificado'), color: colores.neutro },
  ];
  return (
    <Tarjeta
      titulo="Calibración de detectores"
      subtitulo="Detectores con lecturas en el periodo"
      icono={<IconCircleCheck size={16} />}
      className="h-full"
    >
      <DonaEstados segmentos={segmentos} total={equipos.length} unidad="detectores" />
    </Tarjeta>
  );
}

/**
 * Resumen de gases para Inicio. El periodo termina en la última lectura importada
 * y no en hoy: los archivos llegan por lotes y una ventana desde hoy saldría vacía.
 */
export function PanoramaGases() {
  const [flota, setFlota] = useState<FlotaGases | null>(null);
  const [sinLecturas, setSinLecturas] = useState(false);
  const [sinPermiso, setSinPermiso] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelado = false;
    obtenerResumen()
      .then((resumen) => {
        const hasta = resumen.series.reduce((max, s) => (s.hasta > max ? s.hasta : max), '').slice(0, 10);
        if (!hasta) return null;
        return obtenerFlota({ desde: diasAntes(hasta, DIAS_PERIODO - 1), hasta, soloExcepciones: false });
      })
      .then((res) => {
        if (cancelado) return;
        setFlota(res);
        setSinLecturas(res === null);
      })
      .catch((e) => {
        if (cancelado) return;
        // Quien ve el módulo puede no tener `campo:fichas_revisar`: se omite el resumen.
        if (e instanceof ApiError && e.status === 403) setSinPermiso(true);
        else setError(e instanceof Error ? e.message : 'Error inesperado');
      })
      .finally(() => {
        if (!cancelado) setLoading(false);
      });
    return () => {
      cancelado = true;
    };
  }, []);

  if (sinPermiso) return null;

  const suma = (campo: 'alarmas' | 'horasFueraLimite' | 'jornadasSinRegistrar') =>
    flota?.equipos.reduce((acc, e) => acc + e[campo], 0) ?? 0;

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div>
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-400 dark:text-[#3d5a72]">
            Análisis de gases
          </h2>
          {flota && (
            <p className="mt-0.5 text-[11px] text-gray-400 dark:text-[#5b7a8e]">
              {fmtDia(flota.desde)} — {fmtDia(flota.hasta)}, hasta la última lectura importada
            </p>
          )}
        </div>
        <Link
          href={enEspacio(flota ? `/analisis-datos/flota?desde=${flota.desde}&hasta=${flota.hasta}` : '/analisis-datos')}
          className="flex items-center gap-1.5 rounded-lg border border-[#185FA5]/25 dark:border-[#5ba3d9]/30 px-3 py-1.5 text-[12px] font-medium text-[#185FA5] dark:text-[#5ba3d9] hover:gap-2 transition-all"
        >
          Abrir análisis de gases <IconArrowRight size={13} />
        </Link>
      </div>

      {loading ? (
        <Esqueleto />
      ) : error ? (
        <div className="rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-950/20 px-4 py-4 text-[12px] text-red-700 dark:text-red-400">
          {error}
        </div>
      ) : sinLecturas || !flota ? (
        <div className="rounded-2xl border border-dashed border-black/[0.12] dark:border-white/[0.1] px-5 py-8 text-center text-[12.5px] text-gray-500 dark:text-[#5b7a8e]">
          Aún no hay lecturas importadas. Carga los archivos de los detectores en Análisis de gases para ver aquí el resumen.
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Indicador etiqueta="Detectores" valor={flota.totalEquipos} icono={<IconBuildingBroadcastTower size={18} />} />
            <Indicador etiqueta="Alarmas" valor={suma('alarmas')} icono={<IconAlarm size={18} />} />
            <Indicador etiqueta="Horas fuera de límite" valor={suma('horasFueraLimite').toFixed(1)} icono={<IconClockExclamation size={18} />} />
            <Indicador etiqueta="Jornadas sin registrar" valor={suma('jornadasSinRegistrar')} icono={<IconCalendarExclamation size={18} />} />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <AlarmasPorDetector equipos={flota.equipos} />
            <CalibracionDetectores equipos={flota.equipos} />
          </div>
        </div>
      )}
    </section>
  );
}
