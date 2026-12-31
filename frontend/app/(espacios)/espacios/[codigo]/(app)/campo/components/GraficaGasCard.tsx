'use client';

import { useMemo, type RefObject } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { limiteDeGas, type SerieGas } from '../gases-data.parser';

interface GraficaGasCardProps {
  serie: SerieGas;
  /** Hora de la primera lectura (HH:MM); el eje X se etiqueta con la hora real del día. */
  horaInicio: string | null;
  /** Contenedor de la gráfica que se captura para el PDF (solo el gas principal). */
  graficaRef?: RefObject<HTMLDivElement | null>;
}

const COLOR_LINEA = '#22d3ee';
const COLOR_LIMITE = '#f87171';
const COLOR_GRID = '#1e2d40';
const COLOR_TEXTO = '#94a3b8';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function minutosDesde(hora: string | null): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(hora ?? '');
  return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : null;
}

function formatearNivel(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 100) return v.toFixed(0);
  if (abs >= 10) return v.toFixed(1);
  return v.toFixed(2).replace(/\.?0+$/, '') || '0';
}

/**
 * Gráfica de evolución temporal de un gas con su límite de referencia. El eje
 * Y se acota al rango de las lecturas y los límites (no arranca en 0) para que
 * se vea la variación real, y las zonas fuera de límite se sombrean en rojo.
 */
export function GraficaGasCard({ serie, horaInicio, graficaRef }: GraficaGasCardProps) {
  const limite = limiteDeGas(serie.nombre);
  const baseMin = minutosDesde(horaInicio);

  const etiquetaHora = (minuto: number): string => {
    if (baseMin === null) return `${Math.round(minuto)} min`;
    const total = Math.round(baseMin + minuto) % (24 * 60);
    return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
  };

  const resumen = useMemo(() => {
    const niveles = serie.puntos.map((p) => p.nivel);
    if (niveles.length === 0) return null;
    const min = Math.min(...niveles);
    const max = Math.max(...niveles);
    const promedio = niveles.reduce((a, b) => a + b, 0) / niveles.length;
    const fuera = niveles.filter(
      (n) => (limite?.minimo != null && n < limite.minimo) || (limite?.maximo != null && n > limite.maximo),
    ).length;

    let lo = min;
    let hi = max;
    if (limite?.minimo != null) lo = Math.min(lo, limite.minimo);
    if (limite?.maximo != null) hi = Math.max(hi, limite.maximo);
    const pad = (hi - lo || Math.abs(hi) * 0.1 || 1) * 0.15;
    lo -= pad;
    hi += pad;
    // Los gases en ppm no bajan de 0; O2 sí puede mostrar por debajo de 19.5.
    if (min >= 0 && lo < 0 && limite?.minimo == null) lo = 0;

    return { min, max, promedio, fuera, total: niveles.length, dominio: [lo, hi] as [number, number] };
  }, [serie.puntos, limite]);

  if (!resumen) return null;

  const estado: { texto: string; cls: string } = !limite
    ? { texto: 'Sin límite de referencia', cls: 'bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-gray-300' }
    : resumen.fuera > 0
      ? {
          texto:
            limite.minimo != null && resumen.min < limite.minimo
              ? `Deficiencia: mín ${formatearNivel(resumen.min)} ${serie.unidad} < ${limite.minimo}`
              : `Supera el límite (${limite.maximo} ${serie.unidad})`,
          cls: 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300',
        }
      : { texto: 'Dentro del límite', cls: 'bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300' };

  const tiles: { etiqueta: string; valor: string }[] = [
    { etiqueta: 'Mín', valor: `${formatearNivel(resumen.min)} ${serie.unidad}` },
    { etiqueta: 'Máx', valor: `${formatearNivel(resumen.max)} ${serie.unidad}` },
    { etiqueta: 'Promedio', valor: `${formatearNivel(resumen.promedio)} ${serie.unidad}` },
    { etiqueta: 'Lecturas', valor: String(resumen.total) },
  ];
  if (limite) {
    tiles.push({
      etiqueta: 'Fuera de límite',
      valor: `${resumen.fuera} (${Math.round((resumen.fuera / resumen.total) * 100)} %)`,
    });
  }

  const pocosPuntos = serie.puntos.length <= 30;
  // Con una sola lectura el eje X necesita un rango explícito para dibujar el punto.
  const dominioX: [number | 'dataMin', number | 'dataMax'] =
    serie.puntos.length > 1
      ? ['dataMin', 'dataMax']
      : [serie.puntos[0].minuto - 30, serie.puntos[0].minuto + 30];

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] font-semibold text-gray-700 dark:text-gray-200">
          {serie.nombre}{' '}
          <span className="font-normal text-gray-400">
            ({serie.unidad}){limite ? ` · ${limite.norma}` : ''}
          </span>
        </p>
        <span className={`text-[10.5px] font-medium px-2 py-0.5 rounded-full ${estado.cls}`}>{estado.texto}</span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {tiles.map((t) => (
          <div
            key={t.etiqueta}
            className="rounded-lg border border-black/[0.06] dark:border-white/[0.06] bg-gray-50 dark:bg-project-input/60 px-2.5 py-1.5"
          >
            <p className="text-[9.5px] uppercase tracking-wide text-gray-400">{t.etiqueta}</p>
            <p className="text-[12px] font-semibold text-gray-800 dark:text-gray-100 tabular-nums">{t.valor}</p>
          </div>
        ))}
      </div>

      <div
        ref={graficaRef}
        className="relative h-56 rounded-lg overflow-hidden"
        style={{ backgroundColor: '#0e1c2f' }}
      >
        <span className="absolute top-1.5 right-3 text-[9px] font-semibold z-10" style={{ color: COLOR_TEXTO }}>
          {serie.unidad}
        </span>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={serie.puntos} margin={{ top: 18, right: 14, left: 0, bottom: 4 }}>
            <CartesianGrid stroke={COLOR_GRID} vertical={false} />
            <XAxis
              dataKey="minuto"
              type="number"
              domain={dominioX}
              tick={{ fontSize: 9, fill: COLOR_TEXTO }}
              tickFormatter={etiquetaHora}
              stroke={COLOR_GRID}
              tickCount={7}
            />
            <YAxis
              domain={resumen.dominio}
              tick={{ fontSize: 9, fill: COLOR_TEXTO }}
              tickFormatter={formatearNivel}
              width={44}
              stroke={COLOR_GRID}
            />
            <Tooltip
              formatter={(v) => [`${formatearNivel(Number(v))} ${serie.unidad}`, serie.nombre]}
              labelFormatter={(m) => `Hora ${etiquetaHora(Number(m))}`}
              contentStyle={{ backgroundColor: '#0e1c2f', border: `1px solid ${COLOR_GRID}`, fontSize: 11 }}
              labelStyle={{ color: COLOR_TEXTO }}
              itemStyle={{ color: COLOR_LINEA }}
            />
            {limite?.minimo != null && (
              <ReferenceArea y1={resumen.dominio[0]} y2={limite.minimo} fill={COLOR_LIMITE} fillOpacity={0.12} />
            )}
            {limite?.maximo != null && (
              <ReferenceArea y1={limite.maximo} y2={resumen.dominio[1]} fill={COLOR_LIMITE} fillOpacity={0.12} />
            )}
            {limite?.minimo != null && (
              <ReferenceLine
                y={limite.minimo}
                stroke={COLOR_LIMITE}
                strokeDasharray="6 4"
                label={{ value: `Mín ${limite.minimo} ${serie.unidad}`, position: 'insideBottomLeft', fontSize: 9, fill: COLOR_LIMITE }}
              />
            )}
            {limite?.maximo != null && (
              <ReferenceLine
                y={limite.maximo}
                stroke={COLOR_LIMITE}
                strokeDasharray="6 4"
                label={{ value: `Límite ${limite.maximo} ${serie.unidad}`, position: 'insideTopLeft', fontSize: 9, fill: COLOR_LIMITE }}
              />
            )}
            <Line
              type="monotone"
              dataKey="nivel"
              stroke={COLOR_LINEA}
              strokeWidth={2}
              dot={pocosPuntos ? { r: 3, fill: COLOR_LINEA, stroke: '#0e1c2f', strokeWidth: 1 } : false}
              activeDot={{ r: 4 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
