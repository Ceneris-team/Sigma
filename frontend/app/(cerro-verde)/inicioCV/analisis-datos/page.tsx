'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  IconAlertTriangle,
  IconArrowDownRight,
  IconArrowUpRight,
  IconChartHistogram,
  IconClock,
  IconFileSpreadsheet,
  IconFlask,
  IconRefresh,
  IconTrash,
  IconUpload,
} from '@tabler/icons-react';
import { getErrorMessage } from '@/lib/api';
import {
  eliminarImportacion,
  guardarUmbral,
  importarExcel,
  obtenerResumen,
  obtenerSerie,
  type GuardarUmbralInput,
  type HoraAgregada,
  type Resumen,
  type Serie,
  type SerieDisponible,
  type Umbral,
} from '@/modules/monitoreo/analisis-datos.api';
import { useEsEntornoDemo } from '@/modules/espacios/useEntornoDemo';
import { useTheme } from '@/modules/theme/ThemeContext';
import { CvEsqueleto, CvError, CvPanelHero, CvVacio } from '@/components/cerro-verde/CvPanelUi';
import { EChart, type EChartOption } from '@/components/cerro-verde/EChart';
import type { LineSeriesOption } from 'echarts/charts';

/**
 * "Análisis de datos" (Cerro Verde): seguimiento en el tiempo de las lecturas
 * de detectores de gases importadas del export de Blackline. El backend agrega
 * hora a hora en SQL; aquí solo se elige la serie, se dibuja y se editan los
 * límites.
 */

/** Colores validados en ambos fondos (#ffffff y #192121); no cambiar a ojo. */
const COLORES = {
  light: {
    promedio: '#2a78d6',
    maximo: '#c2410c',
    minimo: '#0f766e',
    puntos: '#898781',
    limite: '#dc2626',
    exposicion: '#b45309',
    banda: 'rgba(12, 163, 12, 0.08)',
    grid: '#e5e7eb',
    eje: '#6b7280',
    ink: '#111827',
    fondoTooltip: '#ffffff',
  },
  dark: {
    promedio: '#5aa2f0',
    maximo: '#fb923c',
    minimo: '#2dd4bf',
    puntos: '#8fa3a3',
    limite: '#f87171',
    exposicion: '#fbbf24',
    banda: 'rgba(12, 163, 12, 0.12)',
    grid: '#2c3435',
    eje: '#8fa3a3',
    ink: '#dce4e4',
    fondoTooltip: '#232b2c',
  },
};

const VENTANAS_MIN = [5, 10, 15, 30, 60];

const GAS_LABEL: Record<string, string> = { O2: 'O₂', H2S: 'H₂S', SO2: 'SO₂', CO: 'CO', LEL: 'LEL', CO2: 'CO₂', NO2: 'NO₂' };

const inputCls =
  'mt-1 w-full rounded-lg border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container-high)] px-3 py-2 text-sm text-[var(--lg-on-surface)] focus:outline-none focus:ring-2 focus:ring-[rgba(255,225,108,0.45)]';
const labelCls = 'block text-[11px] font-medium uppercase tracking-wide text-[var(--lg-on-surface-variant)]';
const btnSecundario =
  'inline-flex items-center gap-2 rounded-xl border border-[var(--lg-overlay-border)] px-3 py-2 text-sm text-[var(--lg-on-surface-variant)] transition-colors hover:bg-[var(--lg-overlay-medium)] hover:text-[var(--lg-on-surface)] disabled:opacity-50';
const btnPrimario =
  'inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-black transition-opacity disabled:opacity-50';

function gasLabel(gas: string): string {
  return GAS_LABEL[gas] ?? gas;
}

/** `YYYY-MM-DDTHH:mm:ss` (wall-clock) → Date en la zona del navegador, sin desplazar. */
function aFecha(iso: string): Date {
  return new Date(iso);
}

function fmtHora(iso: string): string {
  const d = aFecha(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-PE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
}

function fmtDia(iso: string): string {
  const d = aFecha(iso.length === 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' });
}

function fmtValor(v: number | null | undefined, decimales = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toLocaleString('es-PE', { minimumFractionDigits: 0, maximumFractionDigits: decimales });
}

function fmtCambio(v: number | null): string {
  if (v === null) return '—';
  const s = fmtValor(Math.abs(v));
  return v > 0 ? `+${s}` : v < 0 ? `−${s}` : s;
}

function fmtMinutos(min: number): string {
  if (min < 60) return `${fmtValor(min, 0)} min`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

function fmtBytesFilas(n: number): string {
  return n.toLocaleString('es-PE');
}

/** Máximos locales del máximo horario, para etiquetar los picos con su valor. */
function picosLocales(horas: HoraAgregada[], n = 6): HoraAgregada[] {
  const conDatos = horas.filter((h) => h.maximo !== null);
  const picos: HoraAgregada[] = [];
  for (let i = 0; i < conDatos.length; i++) {
    const v = conDatos[i].maximo!;
    const prev = conDatos[i - 1]?.maximo ?? -Infinity;
    const next = conDatos[i + 1]?.maximo ?? -Infinity;
    if (v >= prev && v >= next && (v > prev || v > next || conDatos.length === 1)) picos.push(conDatos[i]);
  }
  return picos.sort((a, b) => b.maximo! - a.maximo!).slice(0, n);
}

// ── Componentes de presentación ──────────────────────────────────────────────

function Tarjeta({ titulo, extra, children }: { titulo: string; extra?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)] p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)]">{titulo}</h3>
        {extra}
      </div>
      {children}
    </section>
  );
}

function Kpi({
  etiqueta,
  valor,
  unidad,
  detalle,
  tono = 'normal',
}: {
  etiqueta: string;
  valor: string;
  unidad?: string;
  detalle?: React.ReactNode;
  tono?: 'normal' | 'alerta' | 'peligro' | 'apagado';
}) {
  const color =
    tono === 'peligro'
      ? 'text-red-600 dark:text-red-300'
      : tono === 'alerta'
        ? 'text-amber-700 dark:text-amber-300'
        : tono === 'apagado'
          ? 'text-[var(--lg-on-surface-variant)]'
          : 'text-[var(--lg-on-surface)]';
  return (
    <div className="rounded-2xl border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)] p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)]">{etiqueta}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${color}`}>
        {valor}
        {unidad && valor !== '—' && <span className="ml-1 text-sm font-normal text-[var(--lg-on-surface-variant)]">{unidad}</span>}
      </p>
      {detalle && <p className="mt-1 text-xs text-[var(--lg-on-surface-variant)]">{detalle}</p>}
    </div>
  );
}

function Aviso({ tono, children }: { tono: 'amber' | 'red' | 'info'; children: React.ReactNode }) {
  const cls =
    tono === 'red'
      ? 'border-red-400/40 bg-red-400/10 text-red-700 dark:text-red-200'
      : tono === 'amber'
        ? 'border-amber-400/40 bg-amber-400/10 text-amber-700 dark:text-amber-200'
        : 'border-[var(--lg-overlay-border)] bg-[var(--lg-overlay-soft)] text-[var(--lg-on-surface-variant)]';
  return (
    <div className={`flex items-start gap-2 rounded-xl border px-4 py-2.5 text-[13px] ${cls}`}>
      {tono === 'info' ? <IconClock size={16} className="mt-0.5 shrink-0" /> : <IconAlertTriangle size={16} className="mt-0.5 shrink-0" />}
      <div>{children}</div>
    </div>
  );
}

function Chip({ tono, children }: { tono: 'rojo' | 'ambar' | 'verde' | 'gris'; children: React.ReactNode }) {
  const cls = {
    rojo: 'bg-red-500/15 text-red-700 dark:text-red-300',
    ambar: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    verde: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
    gris: 'bg-[var(--lg-overlay-medium)] text-[var(--lg-on-surface-variant)]',
  }[tono];
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${cls}`}>{children}</span>;
}

// ── Editor de umbrales ───────────────────────────────────────────────────────

function EditorUmbral({ umbral, onGuardado }: { umbral: Umbral; onGuardado: (u: Umbral) => void }) {
  const [valores, setValores] = useState<Record<keyof GuardarUmbralInput, string>>({
    limiteInferior: '',
    limiteSuperior: '',
    stel: '',
    twa: '',
    umbralCambio: '1',
  });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);

  // Al cambiar de gas se resiembra el formulario durante el render (patrón
  // "adjusting state during rendering") para evitar setState en un efecto.
  const [umbralBase, setUmbralBase] = useState<Umbral | null>(null);
  if (umbralBase !== umbral) {
    setUmbralBase(umbral);
    setValores({
      limiteInferior: umbral.limiteInferior?.toString() ?? '',
      limiteSuperior: umbral.limiteSuperior?.toString() ?? '',
      stel: umbral.stel?.toString() ?? '',
      twa: umbral.twa?.toString() ?? '',
      umbralCambio: umbral.umbralCambio.toString(),
    });
    setOk(false);
    setError(null);
  }

  const campo = (clave: keyof GuardarUmbralInput, etiqueta: string, ayuda: string) => (
    <label className={labelCls}>
      {etiqueta}
      <input
        type="number"
        step="any"
        inputMode="decimal"
        className={inputCls}
        value={valores[clave]}
        placeholder="sin límite"
        onChange={(e) => setValores((p) => ({ ...p, [clave]: e.target.value }))}
      />
      <span className="mt-1 block text-[11px] normal-case tracking-normal text-[var(--lg-on-surface-variant)]">{ayuda}</span>
    </label>
  );

  const guardar = async () => {
    const num = (s: string): number | null => (s.trim() === '' ? null : Number(s));
    const input: GuardarUmbralInput = {
      limiteInferior: num(valores.limiteInferior),
      limiteSuperior: num(valores.limiteSuperior),
      stel: num(valores.stel),
      twa: num(valores.twa),
      umbralCambio: num(valores.umbralCambio) ?? 0,
    };
    if (Object.values(input).some((v) => v !== null && !Number.isFinite(v))) {
      setError('Revisa los valores: deben ser números.');
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      const u = await guardarUmbral(umbral.gas, input);
      setOk(true);
      onGuardado(u);
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo guardar el umbral.'));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {campo('limiteInferior', 'Límite inferior', `Marca en rojo por debajo (${umbral.unidad}).`)}
        {campo('limiteSuperior', 'Límite superior', `Marca en rojo por encima (${umbral.unidad}).`)}
        {campo('stel', 'STEL', 'Media de 15 min de referencia.')}
        {campo('twa', 'TWA', 'Media de 8 h de referencia.')}
        {campo('umbralCambio', 'Umbral de cambio', 'Δ del promedio entre horas que marca una inflexión.')}
      </div>
      {error && <CvError>{error}</CvError>}
      <div className="flex items-center gap-3">
        <button type="button" onClick={guardar} disabled={guardando} className={btnPrimario} style={{ background: 'rgb(255, 225, 108)' }}>
          {guardando ? 'Guardando…' : 'Guardar límites'}
        </button>
        {ok && <span className="text-xs text-emerald-600 dark:text-emerald-300">Guardado. La serie se recalculó con los nuevos límites.</span>}
      </div>
    </div>
  );
}

// ── Opción del gráfico ───────────────────────────────────────────────────────

type Vista = 'lecturas' | 'horas';

/** Rango del eje Y: el dato con margen y, si se pide, también los límites. */
function rangoEje(valores: number[], u: Umbral, verLimitesEnEje: boolean): { yMin: number; yMax: number } {
  let yMin = Math.min(...valores);
  let yMax = Math.max(...valores);
  if (verLimitesEnEje) {
    for (const l of [u.limiteInferior, u.limiteSuperior, u.stel, u.twa]) {
      if (l !== null) {
        yMin = Math.min(yMin, l);
        yMax = Math.max(yMax, l);
      }
    }
  }
  const margen = Math.max((yMax - yMin) * 0.12, 0.1);
  return { yMin: Math.floor((yMin - margen) * 10) / 10, yMax: Math.ceil((yMax + margen) * 10) / 10 };
}

function lineasLimite(u: Umbral, unidad: string, colores: (typeof COLORES)['light']): MarkLineData {
  const limites: MarkLineData = [];
  const agregar = (nombre: string, valor: number | null, color: string) => {
    if (valor === null) return;
    limites.push({
      name: `${nombre} ${fmtValor(valor)} ${unidad}`,
      yAxis: valor,
      lineStyle: { color, type: 'dashed', width: 1.5 },
      label: { show: true, formatter: '{b}', position: 'insideEndTop', color, fontSize: 11 },
    });
  };
  agregar('Límite inferior', u.limiteInferior, colores.limite);
  agregar('Límite superior', u.limiteSuperior, colores.limite);
  agregar('STEL', u.stel, colores.exposicion);
  agregar('TWA', u.twa, colores.exposicion);
  return limites;
}

/** Máximos locales de una serie de valores (índices), los `n` más altos. */
function indicesPicos(valores: number[], n: number): number[] {
  const picos: number[] = [];
  for (let i = 0; i < valores.length; i++) {
    const v = valores[i];
    const prev = valores[i - 1] ?? -Infinity;
    const next = valores[i + 1] ?? -Infinity;
    if (v >= prev && v >= next && (v > prev || v > next || valores.length === 1)) picos.push(i);
  }
  return picos.sort((a, b) => valores[b] - valores[a]).slice(0, n);
}

/**
 * Vista "Lecturas": la misma gráfica que arma Blackline (una línea continua
 * con cada lectura en secuencia, eje de fecha/hora), con los límites
 * rotulados, el valor sobre los picos y los periodos sin medición marcados.
 */
function construirOpcionLecturas(serie: Serie, theme: 'light' | 'dark', unidad: string, verLimitesEnEje: boolean): EChartOption {
  const colores = COLORES[theme];
  const u = serie.umbral;
  const puntos = serie.puntos;
  const etiquetas = puntos.map(([iso]) => fmtHora(iso));
  const valores = puntos.map(([, v]) => v);
  const { yMin, yMax } = rangoEje(valores, u, verLimitesEnEje);

  // Huecos: saltos de más de 1 h entre lecturas consecutivas (con eje de
  // categorías la línea no se corta, así que se marcan con una raya vertical).
  const huecos: MarkLineData = [];
  for (let i = 1; i < puntos.length; i++) {
    const dif = (aFecha(puntos[i][0]).getTime() - aFecha(puntos[i - 1][0]).getTime()) / 60000;
    if (dif > 60) {
      huecos.push({
        xAxis: i,
        name: `sin medición ${fmtMinutos(dif)}`,
        lineStyle: { color: colores.eje, type: 'dotted', width: 1 },
        label: { show: true, formatter: '{b}', position: 'insideStartTop', color: colores.eje, fontSize: 10 },
      });
    }
  }

  const picos = indicesPicos(valores, 6).map((i) => ({
    name: 'Pico',
    coord: [i, valores[i]],
    value: fmtValor(valores[i]),
    itemStyle: { color: colores.maximo },
  }));
  let minimos: typeof picos = [];
  if (u.limiteInferior !== null && valores.length > 0) {
    const i = valores.indexOf(Math.min(...valores));
    minimos = [{ name: 'Mínimo', coord: [i, valores[i]], value: fmtValor(valores[i]), itemStyle: { color: colores.minimo } }];
  }

  // Lecturas fuera de límite en rojo.
  const fuera = (v: number) => (u.limiteSuperior !== null && v > u.limiteSuperior) || (u.limiteInferior !== null && v < u.limiteInferior);

  return {
    animation: false,
    grid: { left: 56, right: 24, top: 40, bottom: 96 },
    legend: { top: 4, textStyle: { color: colores.ink, fontSize: 12 }, icon: 'circle', itemWidth: 8, itemHeight: 8 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: colores.fondoTooltip,
      borderColor: colores.grid,
      textStyle: { color: colores.ink, fontSize: 12 },
      axisPointer: { type: 'cross', label: { backgroundColor: colores.eje } },
      formatter: (params: unknown) => {
        const lista = (Array.isArray(params) ? params : [params]) as Array<{ dataIndex: number }>;
        if (lista.length === 0) return '';
        const [iso, v] = puntos[lista[0].dataIndex];
        const fecha = aFecha(iso).toLocaleString('es-PE', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
        const estado = fuera(v) ? '<br/><span style="color:#dc2626">Fuera de límite</span>' : '';
        return `<b>${fecha}</b><br/>${gasLabel(serie.gas)}: <b>${fmtValor(v)} ${unidad}</b>${estado}`;
      },
    },
    xAxis: {
      type: 'category',
      data: etiquetas,
      boundaryGap: false,
      axisLine: { lineStyle: { color: colores.grid } },
      axisTick: { alignWithLabel: true },
      axisLabel: { color: colores.eje, fontSize: 10, rotate: 60, hideOverlap: true },
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value',
      min: yMin,
      max: yMax,
      name: unidad,
      nameTextStyle: { color: colores.eje, fontSize: 11, align: 'right' },
      axisLabel: { color: colores.eje, fontSize: 11 },
      splitLine: { lineStyle: { color: colores.grid, type: 'dashed' } },
    },
    dataZoom: [
      { type: 'inside', xAxisIndex: 0 },
      { type: 'slider', xAxisIndex: 0, height: 22, bottom: 12, borderColor: colores.grid, textStyle: { color: colores.eje, fontSize: 10 } },
    ],
    series: [
      {
        name: `${gasLabel(serie.gas)} (${unidad})`,
        type: 'line',
        data: valores.map((v) => ({ value: v, itemStyle: fuera(v) ? { color: colores.limite, borderColor: colores.limite } : undefined })),
        showSymbol: true,
        symbolSize: 4,
        lineStyle: { width: 1.5, color: colores.promedio },
        itemStyle: { color: colores.promedio },
        areaStyle: { color: colores.promedio, opacity: 0.08 },
        markLine: { silent: true, symbol: 'none', data: [...lineasLimite(u, unidad, colores), ...huecos] },
        markArea:
          u.limiteInferior !== null && u.limiteSuperior !== null
            ? { silent: true, data: [[{ yAxis: u.limiteInferior, name: 'Banda segura', itemStyle: { color: colores.banda } }, { yAxis: u.limiteSuperior }]] }
            : undefined,
        markPoint: {
          symbol: 'pin',
          symbolSize: 36,
          label: { fontSize: 10, color: '#fff', fontWeight: 'bold' },
          data: [...picos, ...minimos],
        },
      },
    ],
  };
}

/** Vista "Por hora": mínimo, promedio y máximo por hora; los huecos cortan la línea. */
function construirOpcionHoras(serie: Serie, theme: 'light' | 'dark', unidad: string, verLimitesEnEje: boolean, verLecturas: boolean): EChartOption {
  const colores = COLORES[theme];
  const u = serie.umbral;
  const horas = serie.horas;
  const t = (iso: string) => aFecha(iso).getTime();
  const datosMin = horas.map((h) => [t(h.hora), h.minimo]);
  const datosProm = horas.map((h) => [t(h.hora), h.promedio]);
  const datosMax = horas.map((h) => [t(h.hora), h.maximo]);

  const valores = horas.flatMap((h) => [h.minimo, h.maximo]).filter((v): v is number => v !== null);
  const { yMin, yMax } = rangoEje(valores, u, verLimitesEnEje);

  const limites = lineasLimite(u, unidad, colores);

  const banda: MarkAreaData = [];
  if (u.limiteInferior !== null && u.limiteSuperior !== null) {
    banda.push([
      { yAxis: u.limiteInferior, name: 'Banda segura', itemStyle: { color: colores.banda } },
      { yAxis: u.limiteSuperior },
    ]);
  }

  const picos = picosLocales(horas).map((h) => ({
    name: 'Pico',
    coord: [t(h.hora), h.maximo!],
    value: fmtValor(h.maximo),
    itemStyle: { color: colores.maximo },
  }));

  const inflexiones = horas
    .filter((h) => h.inflexion && h.promedio !== null)
    .map((h) => ({
      name: 'Inflexión',
      coord: [t(h.hora), h.promedio!],
      value: `Δ ${fmtCambio(h.cambio)}`,
      symbol: 'pin',
      symbolSize: 42,
      itemStyle: { color: colores.exposicion },
      label: { color: '#111827', fontSize: 10 },
    }));

  const minimoGlobal = serie.exposicion.minimo;

  const series: NonNullable<EChartOption['series']> = [
    {
      name: 'Máximo',
      type: 'line',
      data: datosMax,
      connectNulls: false,
      showSymbol: true,
      symbolSize: 5,
      lineStyle: { width: 1.5, color: colores.maximo },
      itemStyle: { color: colores.maximo },
      markPoint: {
        symbol: 'circle',
        symbolSize: 34,
        label: { fontSize: 10, color: '#fff', fontWeight: 'bold' },
        data: picos,
      },
    },
    {
      name: 'Promedio',
      type: 'line',
      data: datosProm,
      connectNulls: false,
      showSymbol: true,
      symbolSize: 5,
      lineStyle: { width: 2.5, color: colores.promedio },
      itemStyle: { color: colores.promedio },
      markLine: {
        silent: true,
        symbol: 'none',
        data: limites,
      },
      markArea: banda.length ? { silent: true, data: banda } : undefined,
      markPoint: inflexiones.length ? { data: inflexiones } : undefined,
    },
    {
      name: 'Mínimo',
      type: 'line',
      data: datosMin,
      connectNulls: false,
      showSymbol: true,
      symbolSize: 5,
      lineStyle: { width: 1.5, color: colores.minimo, type: 'dashed' },
      itemStyle: { color: colores.minimo },
      markPoint:
        minimoGlobal && u.limiteInferior !== null
          ? {
              symbol: 'circle',
              symbolSize: 34,
              label: { fontSize: 10, color: '#fff', fontWeight: 'bold' },
              data: [{ name: 'Mínimo', coord: [t(minimoGlobal.hora.slice(0, 13) + ':00:00'), minimoGlobal.valor], value: fmtValor(minimoGlobal.valor), itemStyle: { color: colores.minimo } }],
            }
          : undefined,
    },
  ];
  if (verLecturas) {
    series.push({
      name: 'Lecturas',
      type: 'scatter',
      data: serie.puntos.map(([iso, v]) => [t(iso), v]),
      symbolSize: 4,
      itemStyle: { color: colores.puntos, opacity: 0.55 },
      z: 1,
    });
  }

  const porHora = new Map(horas.map((h) => [t(h.hora), h]));

  return {
    animation: false,
    color: [colores.maximo, colores.promedio, colores.minimo, colores.puntos],
    grid: { left: 56, right: 24, top: 44, bottom: 72 },
    legend: { top: 4, textStyle: { color: colores.ink, fontSize: 12 }, icon: 'circle', itemWidth: 8, itemHeight: 8 },
    tooltip: {
      trigger: 'axis',
      backgroundColor: colores.fondoTooltip,
      borderColor: colores.grid,
      textStyle: { color: colores.ink, fontSize: 12 },
      axisPointer: { type: 'cross', label: { backgroundColor: colores.eje } },
      formatter: (params: unknown) => {
        const lista = (Array.isArray(params) ? params : [params]) as Array<{ seriesName: string; value: [number, number | null]; color: string }>;
        if (lista.length === 0) return '';
        const ts = lista[0].value[0];
        const h = porHora.get(ts);
        const cab = h
          ? `<b>${fmtHora(h.hora)}</b> · ${h.lecturas} lect. · ${fmtValor(h.coberturaMin, 0)} min cubiertos`
          : `<b>${new Date(ts).toLocaleString('es-PE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })}</b>`;
        const filas = lista
          .filter((p) => p.value[1] !== null && p.value[1] !== undefined)
          .map((p) => `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${p.color};margin-right:6px"></span>${p.seriesName}: <b>${fmtValor(p.value[1])} ${unidad}</b>`)
          .join('<br/>');
        const extra = h?.cambio !== null && h?.cambio !== undefined ? `<br/>Δ vs hora previa: <b>${fmtCambio(h.cambio)}</b>` : '';
        const estado = h?.fueraLimite ? '<br/><span style="color:#dc2626">Fuera de límite</span>' : h?.inflexion ? '<br/><span style="color:#b45309">Punto de inflexión</span>' : '';
        return `${cab}<br/>${filas}${extra}${estado}`;
      },
    },
    xAxis: {
      type: 'time',
      axisLine: { lineStyle: { color: colores.grid } },
      axisLabel: { color: colores.eje, fontSize: 11, hideOverlap: true },
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value',
      min: yMin,
      max: yMax,
      name: unidad,
      nameTextStyle: { color: colores.eje, fontSize: 11, align: 'right' },
      axisLabel: { color: colores.eje, fontSize: 11 },
      splitLine: { lineStyle: { color: colores.grid, type: 'dashed' } },
    },
    dataZoom: [
      { type: 'inside', xAxisIndex: 0 },
      { type: 'slider', xAxisIndex: 0, height: 22, bottom: 12, borderColor: colores.grid, textStyle: { color: colores.eje, fontSize: 10 } },
    ],
    series,
  };
}

// ── Página ───────────────────────────────────────────────────────────────────

export default function AnalisisDatosPage() {
  const { theme } = useTheme();
  const esDemo = useEsEntornoDemo();

  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [cargandoResumen, setCargandoResumen] = useState(true);
  const [errorResumen, setErrorResumen] = useState<string | null>(null);

  const [equipo, setEquipo] = useState<string>('');
  const [gas, setGas] = useState<string>('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [ventanaMin, setVentanaMin] = useState(10);
  const [vista, setVista] = useState<Vista>('lecturas');
  const [verLimitesEnEje, setVerLimitesEnEje] = useState(true);
  const [verLecturas, setVerLecturas] = useState(false);

  const [serie, setSerie] = useState<Serie | null>(null);
  /** Clave de parámetros de la última serie cargada; si difiere de la actual, está cargando. */
  const [claveCargada, setClaveCargada] = useState('');
  const [errorSerie, setErrorSerie] = useState<string | null>(null);

  const [importando, setImportando] = useState(false);
  const [mensajeImport, setMensajeImport] = useState<{ tono: 'info' | 'red'; texto: string } | null>(null);
  const inputArchivo = useRef<HTMLInputElement>(null);

  // `cargandoResumen` arranca en true, así que la carga inicial no necesita
  // ningún setState síncrono dentro del efecto.
  const traerResumen = useCallback(
    () =>
      obtenerResumen()
        .then((r) => {
          setResumen(r);
          setErrorResumen(null);
        })
        .catch((e) => setErrorResumen(getErrorMessage(e, 'No se pudo cargar el resumen.')))
        .finally(() => setCargandoResumen(false)),
    [],
  );

  const cargarResumen = useCallback(() => {
    setCargandoResumen(true);
    return traerResumen();
  }, [traerResumen]);

  useEffect(() => {
    void traerResumen();
  }, [traerResumen]);

  // Selección por defecto (durante el render): si la combinación actual no
  // existe, el primer gas del equipo elegido o, si no, la serie con más lecturas.
  if (resumen && resumen.series.length > 0 && !resumen.series.some((s) => s.equipo === equipo && s.gas === gas)) {
    const delEquipo = resumen.series.filter((s) => s.equipo === equipo).sort((a, b) => b.lecturas - a.lecturas)[0];
    const mejor = delEquipo ?? [...resumen.series].sort((a, b) => b.lecturas - a.lecturas)[0];
    setEquipo(mejor.equipo);
    setGas(mejor.gas);
  }

  const equipos = useMemo(() => {
    const m = new Map<string, SerieDisponible>();
    for (const s of resumen?.series ?? []) {
      const prev = m.get(s.equipo);
      if (!prev || s.lecturas > prev.lecturas) m.set(s.equipo, s);
    }
    return [...m.values()].sort((a, b) => a.equipo.localeCompare(b.equipo));
  }, [resumen]);

  const gasesDelEquipo = useMemo(
    () => (resumen?.series ?? []).filter((s) => s.equipo === equipo).sort((a, b) => b.lecturas - a.lecturas),
    [resumen, equipo],
  );

  const claveSerie = equipo && gas ? [equipo, gas, desde, hasta, ventanaMin].join('|') : '';
  const cargandoSerie = claveSerie !== '' && claveSerie !== claveCargada;

  const cargarSerie = useCallback(() => {
    if (!claveSerie) return Promise.resolve();
    return obtenerSerie({ equipo, gas, desde: desde || undefined, hasta: hasta || undefined, ventanaMin })
      .then((s) => {
        setSerie(s);
        setErrorSerie(null);
      })
      .catch((e) => setErrorSerie(getErrorMessage(e, 'No se pudo cargar la serie.')))
      .finally(() => setClaveCargada(claveSerie));
  }, [claveSerie, equipo, gas, desde, hasta, ventanaMin]);

  useEffect(() => {
    void cargarSerie();
  }, [cargarSerie]);

  const importar = async (archivo: File) => {
    setImportando(true);
    setMensajeImport(null);
    try {
      const r = await importarExcel(archivo);
      const i = r.importacion;
      setMensajeImport({
        tono: 'info',
        texto: `${archivo.name}: ${fmtBytesFilas(i.filasImportadas)} lecturas nuevas de ${fmtBytesFilas(i.filasTotal)} filas` +
          (i.filasDuplicadas ? ` · ${fmtBytesFilas(i.filasDuplicadas)} ya estaban` : '') +
          (i.filasOmitidas ? ` · ${fmtBytesFilas(i.filasOmitidas)} sin lectura válida` : '') +
          '.',
      });
      await cargarResumen();
      await cargarSerie();
    } catch (e) {
      setMensajeImport({ tono: 'red', texto: getErrorMessage(e, 'No se pudo importar el archivo.') });
    } finally {
      setImportando(false);
      if (inputArchivo.current) inputArchivo.current.value = '';
    }
  };

  const borrarImportacion = async (id: string, nombre: string) => {
    if (!window.confirm(`¿Eliminar la importación "${nombre}" y todas sus lecturas?`)) return;
    try {
      await eliminarImportacion(id);
      await cargarResumen();
      await cargarSerie();
    } catch (e) {
      setMensajeImport({ tono: 'red', texto: getErrorMessage(e, 'No se pudo eliminar la importación.') });
    }
  };

  const onUmbralGuardado = async (u: Umbral) => {
    setResumen((r) => (r ? { ...r, umbrales: r.umbrales.map((x) => (x.gas === u.gas ? u : x)) } : r));
    await cargarSerie();
  };

  const serieActual = gasesDelEquipo.find((s) => s.gas === gas) ?? null;
  const umbralActual = resumen?.umbrales.find((u) => u.gas === gas) ?? null;
  const unidad = serie?.unidad || serieActual?.unidad || '';

  // Sin useMemo manual: el React Compiler memoiza la llamada por sus dependencias.
  const opcion = !serie
    ? null
    : vista === 'lecturas'
      ? construirOpcionLecturas(serie, theme, unidad, verLimitesEnEje)
      : construirOpcionHoras(serie, theme, unidad, verLimitesEnEje, verLecturas);

  // ── Filas de la tabla, con separadores en los huecos ──────────────────────
  const filasTabla = useMemo(() => {
    if (!serie) return [];
    const out: Array<{ tipo: 'hora'; h: HoraAgregada } | { tipo: 'hueco'; horas: number; clave: string }> = [];
    for (const h of serie.horas) {
      if (h.lecturas === 0) continue;
      if (h.horasDesdeAnterior !== null && h.horasDesdeAnterior > 1) {
        out.push({ tipo: 'hueco', horas: h.horasDesdeAnterior - 1, clave: `hueco-${h.hora}` });
      }
      out.push({ tipo: 'hora', h });
    }
    return out;
  }, [serie]);

  const expo = serie?.exposicion ?? null;
  const cobertura = expo && expo.periodoMin > 0 ? Math.min(100, Math.round((expo.coberturaMin / expo.periodoMin) * 100)) : null;
  const horasConDatos = serie ? serie.horas.filter((h) => h.lecturas > 0) : [];
  const horasFuera = horasConDatos.filter((h) => h.fueraLimite).length;
  const horasInflexion = horasConDatos.filter((h) => h.inflexion).length;
  const sinDatos = !cargandoResumen && !!resumen && resumen.series.length === 0;

  return (
    <div className="flex flex-col gap-6">
      <CvPanelHero
        icon={<IconChartHistogram size={28} />}
        titulo="Análisis de datos"
        descripcion="Concentración de gases en el tiempo, a partir del export de los detectores Blackline: qué pasó hora a hora y cuándo se movió algo."
        acciones={
          <button type="button" onClick={() => void cargarResumen().then(cargarSerie)} disabled={cargandoResumen || cargandoSerie} className={btnSecundario}>
            <IconRefresh size={16} className={cargandoResumen || cargandoSerie ? 'animate-spin' : ''} />
            Actualizar
          </button>
        }
      />

      {esDemo && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-[13px] text-amber-700 dark:text-amber-200">
          <IconFlask size={16} />
          Este módulo analiza únicamente las lecturas importadas dentro de este entorno demo.
        </div>
      )}

      {errorResumen && <CvError>{errorResumen}</CvError>}

      {/* Importación */}
      <Tarjeta
        titulo="Importar export de Blackline"
        extra={
          <div className="flex items-center gap-2">
            <input
              ref={inputArchivo}
              type="file"
              accept=".xlsx"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importar(f);
              }}
            />
            <button type="button" onClick={() => inputArchivo.current?.click()} disabled={importando} className={btnPrimario} style={{ background: 'rgb(255, 225, 108)' }}>
              <IconUpload size={16} />
              {importando ? 'Importando…' : 'Subir Excel (.xlsx)'}
            </button>
          </div>
        }
      >
        <p className="mb-3 text-[13px] text-[var(--lg-on-surface-variant)]">
          Se leen las columnas <span className="font-medium">Sensor Type, Date/Time, Device ID, User, Sensor Reading, Units</span> y las coordenadas.
          Volver a subir el mismo archivo no duplica lecturas.
        </p>
        {mensajeImport && <div className="mb-3"><Aviso tono={mensajeImport.tono}>{mensajeImport.texto}</Aviso></div>}
        {cargandoResumen && !resumen && <CvEsqueleto filas={2} alto="h-10" />}
        {resumen && resumen.importaciones.length === 0 && <CvVacio>Todavía no se ha importado ningún archivo.</CvVacio>}
        {resumen && resumen.importaciones.length > 0 && (
          <ul className="divide-y divide-[var(--lg-overlay-border)]">
            {resumen.importaciones.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-[13px]">
                <IconFileSpreadsheet size={16} className="text-[var(--lg-on-surface-variant)]" />
                <span className="font-medium text-[var(--lg-on-surface)]">{i.nombreArchivo}</span>
                <span className="text-[var(--lg-on-surface-variant)]">
                  {fmtBytesFilas(i.filasImportadas)} lecturas
                  {i.desde && i.hasta ? ` · ${fmtDia(i.desde)} → ${fmtDia(i.hasta)}` : ''}
                  {' · subido '}
                  {new Date(i.createdAt).toLocaleString('es-PE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })}
                </span>
                <button
                  type="button"
                  onClick={() => void borrarImportacion(i.id, i.nombreArchivo)}
                  className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[var(--lg-on-surface-variant)] hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-300"
                >
                  <IconTrash size={14} /> Eliminar
                </button>
              </li>
            ))}
          </ul>
        )}
      </Tarjeta>

      {sinDatos && <CvVacio>Sube un export de Blackline para ver el análisis.</CvVacio>}

      {resumen && resumen.series.length > 0 && (
        <>
          {/* Selección de la serie */}
          <Tarjeta titulo="Serie a analizar">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
              <label className={`${labelCls} md:col-span-2`}>
                Equipo
                <select className={inputCls} value={equipo} onChange={(e) => setEquipo(e.target.value)}>
                  {equipos.map((s) => (
                    <option key={s.equipo} value={s.equipo}>
                      {s.equipo}
                      {s.usuario && s.usuario !== s.equipo ? ` · ${s.usuario}` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className={labelCls}>
                Gas
                <select className={inputCls} value={gas} onChange={(e) => setGas(e.target.value)}>
                  {gasesDelEquipo.map((s) => (
                    <option key={s.gas} value={s.gas}>
                      {gasLabel(s.gas)} ({s.lecturas})
                    </option>
                  ))}
                </select>
              </label>
              <label className={labelCls}>
                Desde
                <input type="date" className={inputCls} value={desde} min={serieActual?.desde.slice(0, 10)} max={serieActual?.hasta.slice(0, 10)} onChange={(e) => setDesde(e.target.value)} />
              </label>
              <label className={labelCls}>
                Hasta
                <input type="date" className={inputCls} value={hasta} min={serieActual?.desde.slice(0, 10)} max={serieActual?.hasta.slice(0, 10)} onChange={(e) => setHasta(e.target.value)} />
              </label>
              <label className={labelCls}>
                Vigencia de lectura
                <select className={inputCls} value={ventanaMin} onChange={(e) => setVentanaMin(Number(e.target.value))}>
                  {VENTANAS_MIN.map((v) => (
                    <option key={v} value={v}>
                      {v} min
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-[var(--lg-on-surface-variant)]">
              {serieActual && (
                <span>
                  {fmtBytesFilas(serieActual.lecturas)} lecturas entre {fmtHora(serieActual.desde)} y {fmtHora(serieActual.hasta)}.
                </span>
              )}
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={verLimitesEnEje} onChange={(e) => setVerLimitesEnEje(e.target.checked)} />
                Ampliar el eje hasta los límites
              </label>
              {vista === 'horas' && (
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input type="checkbox" checked={verLecturas} onChange={(e) => setVerLecturas(e.target.checked)} />
                  Superponer lecturas crudas
                </label>
              )}
              {(desde || hasta) && (
                <button type="button" className="underline" onClick={() => { setDesde(''); setHasta(''); }}>
                  Quitar filtro de fechas
                </button>
              )}
            </div>
          </Tarjeta>

          {errorSerie && <CvError>{errorSerie}</CvError>}
          {cargandoSerie && !serie && <CvEsqueleto filas={3} alto="h-28" />}

          {serie && expo && (
            <>
              {/* Avisos sobre la calidad del dato */}
              {expo.negativas > 0 && (
                <Aviso tono="red">
                  El sensor de {gasLabel(gas)} del equipo {serie.equipo} reporta <b>{expo.negativas}</b> lecturas negativas
                  {expo.minimo ? ` (mínimo ${fmtValor(expo.minimo.valor)} ${unidad} el ${fmtHora(expo.minimo.hora)})` : ''}: señal de deriva de cero.
                  Conviene calibrarlo antes de usar su dato.
                </Aviso>
              )}
              {cobertura !== null && cobertura < 50 && (
                <Aviso tono="amber">
                  Muestreo irregular: las lecturas cubren el <b>{cobertura}%</b> del periodo ({fmtMinutos(expo.coberturaMin)} de {fmtMinutos(expo.periodoMin)}, con vigencia de {serie.ventanaMin} min por lectura).
                  {expo.aplicaExposicion ? ' STEL y TWA se calculan sobre el tiempo muestreado y solo son orientativos.' : ''}
                </Aviso>
              )}
              {!expo.aplicaExposicion && (
                <Aviso tono="info">
                  {gasLabel(gas)} se evalúa por mínimo y máximo instantáneo, no por media de exposición: TWA y STEL no aplican.
                </Aviso>
              )}

              {/* Métricas */}
              <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
                <Kpi
                  etiqueta="Pico máximo"
                  valor={fmtValor(expo.pico?.valor ?? null)}
                  unidad={unidad}
                  detalle={expo.pico ? fmtHora(expo.pico.hora) : undefined}
                  tono={expo.pico && serie.umbral.limiteSuperior !== null && expo.pico.valor > serie.umbral.limiteSuperior ? 'peligro' : 'normal'}
                />
                <Kpi
                  etiqueta="Mínimo"
                  valor={fmtValor(expo.minimo?.valor ?? null)}
                  unidad={unidad}
                  detalle={expo.minimo ? fmtHora(expo.minimo.hora) : undefined}
                  tono={expo.minimo && serie.umbral.limiteInferior !== null && expo.minimo.valor < serie.umbral.limiteInferior ? 'peligro' : 'normal'}
                />
                <Kpi
                  etiqueta="STEL (15 min)"
                  valor={expo.aplicaExposicion ? fmtValor(expo.stel?.valor ?? null) : 'n/a'}
                  unidad={unidad}
                  detalle={
                    expo.aplicaExposicion && expo.stel
                      ? `${fmtHora(expo.stel.inicio)} · ${fmtValor(expo.stel.coberturaMin, 0)}/15 min${expo.stel.confiable ? '' : ' · cobertura insuficiente'}`
                      : 'No aplica a este gas'
                  }
                  tono={
                    !expo.aplicaExposicion
                      ? 'apagado'
                      : expo.stel && serie.umbral.stel !== null && expo.stel.valor > serie.umbral.stel
                        ? 'peligro'
                        : expo.stel && !expo.stel.confiable
                          ? 'alerta'
                          : 'normal'
                  }
                />
                <Kpi
                  etiqueta="TWA (8 h)"
                  valor={expo.aplicaExposicion ? fmtValor(expo.twa?.valor ?? null) : 'n/a'}
                  unidad={unidad}
                  detalle={
                    expo.aplicaExposicion && expo.twa
                      ? `${fmtDia(expo.twa.fecha)} · ${fmtMinutos(expo.twa.coberturaMin)} de 8 h${expo.twa.confiable ? '' : ' · cobertura insuficiente'}`
                      : 'No aplica a este gas'
                  }
                  tono={
                    !expo.aplicaExposicion
                      ? 'apagado'
                      : expo.twa && serie.umbral.twa !== null && expo.twa.valor > serie.umbral.twa
                        ? 'peligro'
                        : expo.twa && !expo.twa.confiable
                          ? 'alerta'
                          : 'normal'
                  }
                />
                <Kpi
                  etiqueta="Cobertura"
                  valor={cobertura === null ? '—' : `${cobertura}%`}
                  detalle={`${fmtMinutos(expo.coberturaMin)} de ${fmtMinutos(expo.periodoMin)} · ${horasConDatos.length} h con datos`}
                  tono={cobertura !== null && cobertura < 50 ? 'alerta' : 'normal'}
                />
                <Kpi
                  etiqueta="Horas marcadas"
                  valor={`${horasFuera} / ${horasInflexion}`}
                  detalle={`${horasFuera} fuera de límite · ${horasInflexion} con inflexión (Δ ≥ ${fmtValor(serie.umbral.umbralCambio)} ${unidad})`}
                  tono={horasFuera > 0 ? 'peligro' : horasInflexion > 0 ? 'alerta' : 'normal'}
                />
              </div>

              {/* Gráfico */}
              <Tarjeta
                titulo={`${gasLabel(gas)} · equipo ${serie.equipo} · ${vista === 'lecturas' ? 'concentración por lectura' : 'mínimo, promedio y máximo por hora'}`}
                extra={
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-[11px] text-[var(--lg-on-surface-variant)]">
                      {vista === 'lecturas'
                        ? `${fmtBytesFilas(serie.puntosTotales)} lecturas en secuencia; las rayas verticales son periodos sin medición.`
                        : 'Los cortes de línea son periodos sin medición.'}{' '}
                      Arrastra o usa la barra inferior para acercar.
                    </span>
                    <div className="inline-flex rounded-lg border border-[var(--lg-overlay-border)] p-0.5 text-xs">
                      {(
                        [
                          ['lecturas', 'Lecturas'],
                          ['horas', 'Por hora'],
                        ] as Array<[Vista, string]>
                      ).map(([v, etiqueta]) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setVista(v)}
                          className={`rounded-md px-2.5 py-1 transition-colors ${vista === v ? 'bg-[rgb(255,225,108)] font-semibold text-black' : 'text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)]'}`}
                        >
                          {etiqueta}
                        </button>
                      ))}
                    </div>
                  </div>
                }
              >
                {opcion && horasConDatos.length > 0 ? (
                  <EChart option={opcion} alto={440} />
                ) : (
                  <CvVacio>Sin lecturas en el rango elegido.</CvVacio>
                )}
              </Tarjeta>

              {/* Tabla hora a hora */}
              <Tarjeta titulo="Detalle hora a hora" extra={<span className="text-[11px] text-[var(--lg-on-surface-variant)]">Promedio ponderado por el tiempo que cada lectura estuvo vigente.</span>}>
                {filasTabla.length === 0 ? (
                  <CvVacio>Sin lecturas en el rango elegido.</CvVacio>
                ) : (
                  <div className="max-h-[520px] overflow-auto">
                    <table className="w-full text-[13px]">
                      <thead className="sticky top-0 bg-[var(--lg-surface-container)]">
                        <tr className="text-left text-[11px] uppercase tracking-wide text-[var(--lg-on-surface-variant)]">
                          <th className="pb-2 pr-4 font-semibold">Hora</th>
                          <th className="pb-2 pr-4 text-right font-semibold">Lecturas</th>
                          <th className="pb-2 pr-4 text-right font-semibold">Cobertura</th>
                          <th className="pb-2 pr-4 text-right font-semibold">Mín</th>
                          <th className="pb-2 pr-4 text-right font-semibold">Prom</th>
                          <th className="pb-2 pr-4 text-right font-semibold">Máx</th>
                          <th className="pb-2 pr-4 text-right font-semibold">Δ hora previa</th>
                          <th className="pb-2 font-semibold">Estado</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filasTabla.map((f) =>
                          f.tipo === 'hueco' ? (
                            <tr key={f.clave} className="border-t border-dashed border-[var(--lg-overlay-border-strong)]">
                              <td colSpan={8} className="py-1.5 text-center text-[11px] uppercase tracking-wide text-[var(--lg-on-surface-variant)]">
                                Sin medición · {f.horas} h
                              </td>
                            </tr>
                          ) : (
                            <tr
                              key={f.h.hora}
                              className={`border-t border-[var(--lg-overlay-border)] text-[var(--lg-on-surface)] ${f.h.fueraLimite ? 'bg-red-500/5' : f.h.inflexion ? 'bg-amber-500/5' : ''}`}
                            >
                              <td className="py-2 pr-4 whitespace-nowrap">{fmtHora(f.h.hora)}</td>
                              <td className="py-2 pr-4 text-right tabular-nums">{f.h.lecturas}</td>
                              <td className={`py-2 pr-4 text-right tabular-nums ${f.h.coberturaMin < 15 ? 'text-[var(--lg-on-surface-variant)]' : ''}`}>
                                {fmtValor(f.h.coberturaMin, 0)} min
                              </td>
                              <td className={`py-2 pr-4 text-right tabular-nums ${serie.umbral.limiteInferior !== null && f.h.minimo !== null && f.h.minimo < serie.umbral.limiteInferior ? 'font-semibold text-red-600 dark:text-red-300' : ''}`}>
                                {fmtValor(f.h.minimo)}
                              </td>
                              <td className="py-2 pr-4 text-right font-medium tabular-nums">{fmtValor(f.h.promedio)}</td>
                              <td className={`py-2 pr-4 text-right tabular-nums ${serie.umbral.limiteSuperior !== null && f.h.maximo !== null && f.h.maximo > serie.umbral.limiteSuperior ? 'font-semibold text-red-600 dark:text-red-300' : ''}`}>
                                {fmtValor(f.h.maximo)}
                              </td>
                              <td className={`py-2 pr-4 text-right tabular-nums ${f.h.inflexion ? 'font-semibold text-amber-700 dark:text-amber-300' : ''}`}>
                                <span className="inline-flex items-center justify-end gap-1">
                                  {f.h.cambio !== null && f.h.cambio > 0 && <IconArrowUpRight size={13} />}
                                  {f.h.cambio !== null && f.h.cambio < 0 && <IconArrowDownRight size={13} />}
                                  {fmtCambio(f.h.cambio)}
                                </span>
                              </td>
                              <td className="py-2">
                                <span className="inline-flex flex-wrap gap-1">
                                  {f.h.fueraLimite && <Chip tono="rojo">Fuera de límite</Chip>}
                                  {f.h.inflexion && <Chip tono="ambar">Inflexión</Chip>}
                                  {!f.h.fueraLimite && !f.h.inflexion && <Chip tono="verde">Normal</Chip>}
                                  {f.h.coberturaMin < 15 && <Chip tono="gris">Baja cobertura</Chip>}
                                </span>
                              </td>
                            </tr>
                          ),
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </Tarjeta>
            </>
          )}

          {/* Umbrales */}
          {umbralActual && (
            <Tarjeta titulo={`Límites de ${gasLabel(gas)} (${umbralActual.unidad})`} extra={<span className="text-[11px] text-[var(--lg-on-surface-variant)]">Se guardan en la base de datos y aplican a todo el espacio.</span>}>
              <EditorUmbral umbral={umbralActual} onGuardado={(u) => void onUmbralGuardado(u)} />
            </Tarjeta>
          )}
        </>
      )}
    </div>
  );
}

type MarkLineData = NonNullable<NonNullable<LineSeriesOption['markLine']>['data']>;
type MarkAreaData = NonNullable<NonNullable<LineSeriesOption['markArea']>['data']>;
