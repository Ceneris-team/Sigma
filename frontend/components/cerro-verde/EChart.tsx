"use client";

import { useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import { EffectScatterChart, LineChart, ScatterChart } from "echarts/charts";
import {
  DataZoomComponent,
  GraphicComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  MarkPointComponent,
  TitleComponent,
  TooltipComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import type { ComposeOption } from "echarts/core";
import type {
  EffectScatterSeriesOption,
  LineSeriesOption,
  ScatterSeriesOption,
} from "echarts/charts";
import type {
  DataZoomComponentOption,
  GraphicComponentOption,
  GridComponentOption,
  LegendComponentOption,
  MarkAreaComponentOption,
  MarkLineComponentOption,
  MarkPointComponentOption,
  TooltipComponentOption,
} from "echarts/components";

echarts.use([
  LineChart,
  ScatterChart,
  EffectScatterChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
  GraphicComponent,
  MarkLineComponent,
  MarkPointComponent,
  MarkAreaComponent,
  TitleComponent,
  CanvasRenderer,
]);

export type EChartOption = ComposeOption<
  | LineSeriesOption
  | ScatterSeriesOption
  | EffectScatterSeriesOption
  | GridComponentOption
  | TooltipComponentOption
  | LegendComponentOption
  | DataZoomComponentOption
  | GraphicComponentOption
  | MarkLineComponentOption
  | MarkPointComponentOption
  | MarkAreaComponentOption
>;

/**
 * Componentes que se recrean en cada `setOption` (ver el efecto de abajo).
 * Falta a propósito `tooltip`. Solo tipos de componente: ECharts rechaza en
 * `replaceMerge` claves sueltas como `animation`.
 */
const COMPONENTES = new Set([
  "series",
  "grid",
  "xAxis",
  "yAxis",
  "dataZoom",
  "legend",
  "title",
  "graphic",
]);

/** Rango visible del primer dataZoom, en porcentaje del eje. */
export interface RangoZoom {
  start: number;
  end: number;
}

/**
 * Envoltorio mínimo de ECharts (solo los módulos que usa "Análisis de
 * datos"): crea la instancia una vez, la redimensiona con el contenedor y
 * aplica cada opción con `replaceMerge: ["series"]`, de modo que las series
 * que desaparecen no queden dibujadas pero el dataZoom conserve su estado
 * (y su arrastre) cuando la opción se reconstruye durante el zoom.
 */
export function EChart({
  option,
  alto = 420,
  className,
  onZoom,
  onClic,
}: {
  option: EChartOption;
  alto?: number;
  className?: string;
  /** Rango visible tras un zoom del usuario (con un pequeño retardo). */
  onZoom?: (rango: RangoZoom) => void;
  /** Clic sobre un elemento del gráfico; recibe el `data` del ítem. */
  onClic?: (data: unknown) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);
  const onZoomRef = useRef(onZoom);
  const onClicRef = useRef(onClic);
  useEffect(() => {
    onZoomRef.current = onZoom;
    onClicRef.current = onClic;
  }, [onZoom, onClic]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const inst = echarts.init(el, undefined, { renderer: "canvas" });
    chart.current = inst;
    const ro = new ResizeObserver(() => inst.resize());
    ro.observe(el);
    inst.on("click", (p) => onClicRef.current?.(p.data));
    let temporizador: ReturnType<typeof setTimeout> | null = null;
    inst.on("datazoom", () => {
      if (temporizador) clearTimeout(temporizador);
      temporizador = setTimeout(() => {
        temporizador = null;
        if (inst.isDisposed()) return;
        // Tras la acción el modelo ya tiene start/end en porcentaje, sea
        // cual sea el dataZoom (inside o slider) que la originó.
        const dz = (
          inst.getOption() as {
            dataZoom?: Array<{ start?: number; end?: number }>;
          }
        ).dataZoom?.[0];
        if (dz && dz.start !== undefined && dz.end !== undefined)
          onZoomRef.current?.({ start: dz.start, end: dz.end });
      }, 120);
    });
    return () => {
      if (temporizador) clearTimeout(temporizador);
      ro.disconnect();
      inst.dispose();
      chart.current = null;
    };
  }, []);

  // Componentes de la opción anterior, para que `replaceMerge` también quite
  // los que la nueva ya no trae.
  const tiposPrevios = useRef<string[]>([]);
  useEffect(() => {
    const inst = chart.current;
    if (!inst) return;
    // Se reemplaza todo menos el tooltip. Reemplazando solo las series
    // sobrevivían marcadores del render anterior (el pin del mínimo quedaba
    // dibujado sobre un eje que ya no lo contenía), así que ejes, series,
    // dataZoom, etc. se crean de nuevo como con `notMerge`. Pero `notMerge`
    // también destruye el tooltip, y si el cursor estaba encima durante un
    // zoom el tooltip viejo tenía un refresco en cola que se ejecutaba ya
    // destruido: "Cannot set properties of null (setting 'innerHTML')". El
    // tooltip se fusiona y sigue vivo. El estado del zoom no se pierde porque
    // viaja dentro del propio `option`.
    const tipos = Object.keys(option).filter((k) => COMPONENTES.has(k));
    const replaceMerge = [...new Set([...tiposPrevios.current, ...tipos])];
    tiposPrevios.current = tipos;
    inst.setOption(option, { replaceMerge });
  }, [option]);

  return (
    <div
      ref={ref}
      className={className}
      style={{ height: alto, width: "100%" }}
    />
  );
}
