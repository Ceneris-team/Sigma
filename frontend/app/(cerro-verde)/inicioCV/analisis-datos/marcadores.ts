import type {
  EffectScatterSeriesOption,
  LineSeriesOption,
} from "echarts/charts";
import type { Umbral } from "@/modules/monitoreo/analisis-datos.api";
import { fmtHora, fmtValor } from "./formato";

/**
 * Marcadores tipo callout de los gráficos de Análisis de datos, construidos
 * con `markPoint` (punto + puntero + etiqueta rich) y `effectScatter` (anillo
 * pulsante), para que sigan al zoom sin overlay HTML.
 *
 * - Pico / Mínimo: informativo. Punto pequeño con halo suave y pill
 *   translúcida con borde; sin animación.
 * - PELIGRO: alerta. Punto con anillo pulsante; solo el más crítico lleva la
 *   pill completa (rojo sólido con sombra), el resto solo el punto.
 *
 * Se distinguen por forma, icono y color, no solo por color.
 */

export type MarkPointItem = NonNullable<
  NonNullable<LineSeriesOption["markPoint"]>["data"]
>[number] & {
  /** Texto del tooltip del marcador (lo lee `tooltipMarcadores`). */
  detalle?: string;
};

/** Tooltip de un `markPoint` de marcadores: muestra el `detalle` del ítem. */
export const tooltipMarcadores = {
  trigger: "item" as const,
  formatter: (p: unknown) =>
    (p as { data?: { detalle?: string } }).data?.detalle ?? "",
};

export const COLOR_PICO = "#F59E0B";
export const COLOR_MINIMO = "#14B8A6";
export const COLOR_PELIGRO = "#EF4444";

/** Fondo del área de gráfico por tema (el borde de los puntos lo "recorta"). */
export const FONDO_GRAFICO = { light: "#ffffff", dark: "#192121" } as const;

export interface ContextoMarcador {
  theme: "light" | "dark";
  ink: string;
  yMin: number;
  yMax: number;
  /** Número de posiciones visibles del eje X (para decidir la alineación en los bordes). */
  largo: number;
  /** Primer índice visible (0 si no hay zoom). */
  inicio?: number;
  umbral: Umbral;
  unidad: string;
}

type Lado = "top" | "bottom";
export type Alineado = "left" | "center" | "right";

/** Fracción del eje Y que ocupa una pill de dos líneas con su puntero. */
const ALTO_PILL = 0.16;

function rgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/**
 * Elige arriba/abajo y la alineación horizontal para que la pill quepa en el
 * área del gráfico y no cruce una línea de límite; si nada encaja, se queda
 * con el lado preferido que al menos quepa.
 */
function ubicar(
  ctx: ContextoMarcador,
  i: number,
  y: number,
  preferido: Lado,
): { lado: Lado; align: Alineado } {
  const rango = ctx.yMax - ctx.yMin || 1;
  const f = (y - ctx.yMin) / rango;
  const limites = [ctx.umbral.limiteInferior, ctx.umbral.limiteSuperior]
    .filter((l): l is number => l !== null)
    .map((l) => (l - ctx.yMin) / rango);
  const cabe = (lado: Lado) =>
    lado === "top" ? f + ALTO_PILL <= 1 : f - ALTO_PILL >= 0;
  const tapaLimite = (lado: Lado) =>
    limites.some((l) =>
      lado === "top"
        ? l > f + 0.02 && l < f + ALTO_PILL
        : l < f - 0.02 && l > f - ALTO_PILL,
    );
  const orden: Lado[] =
    preferido === "top" ? ["top", "bottom"] : ["bottom", "top"];
  const lado =
    orden.find((l) => cabe(l) && !tapaLimite(l)) ??
    orden.find(cabe) ??
    preferido;
  const fx = ctx.largo > 1 ? (i - (ctx.inicio ?? 0)) / (ctx.largo - 1) : 0.5;
  const align: Alineado = fx > 0.85 ? "right" : fx < 0.15 ? "left" : "center";
  return { lado, align };
}

/** Triángulo que une la pill con el dato (apunta hacia el punto). */
function puntero(
  coord: [number, number],
  lado: Lado,
  color: string,
  tamPunto: number,
): MarkPointItem {
  const sep = tamPunto / 2 + 5;
  return {
    name: "",
    coord,
    value: "",
    symbol: "triangle",
    symbolSize: [10, 6],
    symbolRotate: lado === "top" ? 180 : 0,
    symbolOffset: [0, lado === "top" ? -sep : sep],
    itemStyle: { color },
    label: { show: false },
    emphasis: { disabled: true },
  };
}

/** Texto del tooltip de un marcador. */
function detalle(
  hora: string,
  valor: number,
  ctx: ContextoMarcador,
  extra?: string,
): string {
  return `<b>${fmtHora(hora)}</b><br/>${fmtValor(valor)} ${ctx.unidad}${extra ? `<br/>${extra}` : ""}`;
}

export interface OpcionesPico {
  /** "Máx" / "Mín"; null para la variante compacta (solo el valor). */
  titulo: "Máx" | "Mín" | null;
  hora: string;
  /** Alineación forzada (anticolisión con otro callout cercano). */
  align?: Alineado;
}

/** Callout informativo (Pico / Mínimo): punto 8 px con halo + pill translúcida. */
export function calloutPico(
  ctx: ContextoMarcador,
  coord: [number, number],
  valor: number,
  { titulo, hora, align: alignForzado }: OpcionesPico,
): MarkPointItem[] {
  const esMin = titulo === "Mín";
  const color = esMin ? COLOR_MINIMO : COLOR_PICO;
  const ubicado = ubicar(ctx, coord[0], coord[1], esMin ? "bottom" : "top");
  const lado = ubicado.lado;
  const align = alignForzado ?? ubicado.align;
  const tam = 8;
  const icono = esMin ? "▼" : "▲";
  const valorTxt = `${fmtValor(valor)} ${ctx.unidad}`;
  return [
    puntero(coord, lado, color, tam),
    {
      name: titulo ?? "Pico",
      coord,
      value: valorTxt,
      symbol: "circle",
      symbolSize: tam,
      itemStyle: {
        color,
        borderColor: FONDO_GRAFICO[ctx.theme],
        borderWidth: 2,
        shadowBlur: 10,
        shadowColor: rgba(color, 0.3),
      },
      emphasis: { disabled: true },
      label: {
        show: true,
        position: lado,
        align,
        distance: 10,
        formatter: titulo
          ? `{ico|${icono}} {tit|${titulo}}\n{val|${valorTxt}}`
          : `{ico|${icono}} {val|${valorTxt}}`,
        backgroundColor: rgba(color, 0.15),
        borderColor: color,
        borderWidth: 1,
        borderRadius: 8,
        padding: [4, 8],
        lineHeight: 15,
        rich: {
          ico: { color, fontSize: 10, fontWeight: "bold" },
          tit: { color: rgba(ctx.ink, 0.8), fontSize: 10 },
          val: { color: ctx.ink, fontSize: 12, fontWeight: 600 },
        },
      },
      detalle: detalle(
        hora,
        valor,
        ctx,
        titulo === "Mín" ? "Mínimo de la serie" : "Pico de la serie",
      ),
    },
  ];
}

/**
 * Punto fuera de límite: cuánto se sale y contra qué límite. Tocar el límite
 * ya cuenta (el detector alarma en ese mismo valor), así que la magnitud
 * puede ser 0.
 */
export function desviacion(
  valor: number,
  u: Umbral,
): { magnitud: number; bajo: boolean; limite: number } | null {
  if (u.limiteSuperior !== null && valor >= u.limiteSuperior)
    return {
      magnitud: valor - u.limiteSuperior,
      bajo: false,
      limite: u.limiteSuperior,
    };
  if (u.limiteInferior !== null && valor <= u.limiteInferior)
    return {
      magnitud: u.limiteInferior - valor,
      bajo: true,
      limite: u.limiteInferior,
    };
  return null;
}

/** Cómo se dice contra qué límite, incluida la lectura que lo toca exacto. */
export function contraLimite(d: {
  magnitud: number;
  bajo: boolean;
  limite: number;
}): string {
  return d.magnitud === 0
    ? `en el límite ${fmtValor(d.limite)}`
    : `${d.bajo ? "bajo" : "sobre"} ${fmtValor(d.limite)}`;
}

/** Callout de alerta (PELIGRO): punto 10 px + pill roja sólida con sombra. */
export function calloutPeligro(
  ctx: ContextoMarcador,
  coord: [number, number],
  valor: number,
  hora: string,
): MarkPointItem[] {
  const d = desviacion(valor, ctx.umbral);
  if (!d) return [];
  const { lado, align } = ubicar(
    ctx,
    coord[0],
    coord[1],
    d.bajo ? "bottom" : "top",
  );
  const tam = 10;
  const contra = contraLimite(d);
  const linea2 = `${fmtValor(valor)} ${ctx.unidad} · ${contra}`;
  // Letter-spacing simulado con espacios finos (el rich text no lo soporta).
  const rotulo = "PELIGRO".split("").join(" ");
  return [
    puntero(coord, lado, COLOR_PELIGRO, tam),
    {
      name: "PELIGRO",
      coord,
      value: linea2,
      symbol: "circle",
      symbolSize: tam,
      itemStyle: {
        color: COLOR_PELIGRO,
        borderColor: FONDO_GRAFICO[ctx.theme],
        borderWidth: 2,
      },
      emphasis: { disabled: true },
      label: {
        show: true,
        position: lado,
        align,
        distance: 10,
        formatter: `{ico|⚠} {tit|${rotulo}}\n{val|${linea2}}`,
        backgroundColor: COLOR_PELIGRO,
        borderRadius: 8,
        padding: [5, 9],
        lineHeight: 15,
        shadowBlur: 12,
        shadowColor: "rgba(239, 68, 68, 0.5)",
        rich: {
          ico: { color: "#ffffff", fontSize: 11 },
          tit: { color: "#ffffff", fontSize: 10, fontWeight: "bold" },
          val: { color: "#ffffff", fontSize: 11 },
        },
      },
      detalle: detalle(hora, valor, ctx, `Límite infringido: ${contra}`),
    },
  ];
}

export interface PuntoPeligro {
  coord: [number, number];
  valor: number;
  hora: string;
}

/**
 * Serie de alertas: anillo pulsante en cada punto fuera de límite y callout
 * completo solo en el más crítico (mayor desviación respecto a su límite).
 */
export function serieAlertas(
  ctx: ContextoMarcador,
  puntos: PuntoPeligro[],
): EffectScatterSeriesOption | null {
  if (puntos.length === 0) return null;
  const critico = puntos.reduce((a, b) =>
    (desviacion(b.valor, ctx.umbral)?.magnitud ?? 0) >
    (desviacion(a.valor, ctx.umbral)?.magnitud ?? 0)
      ? b
      : a,
  );
  return {
    name: "Alertas",
    type: "effectScatter",
    // El ripple necesita el reloj de animación aunque el resto del gráfico
    // se pinte sin transiciones.
    animation: true,
    data: puntos.map((p) => ({
      value: p.coord,
      tooltip: {
        formatter: () => {
          const d = desviacion(p.valor, ctx.umbral);
          return detalle(
            p.hora,
            p.valor,
            ctx,
            d ? `Límite infringido: ${contraLimite(d)}` : undefined,
          );
        },
      },
    })),
    symbolSize: 10,
    itemStyle: {
      color: COLOR_PELIGRO,
      borderColor: FONDO_GRAFICO[ctx.theme],
      borderWidth: 2,
    },
    rippleEffect: { period: 1.5, scale: 3, brushType: "stroke", number: 2 },
    // Con muchas horas fuera de límite el pulso permanente es ruido: los
    // puntos siguen en rojo y el anillo solo aparece al pasar el cursor.
    showEffectOn: puntos.length > 12 ? "emphasis" : "render",
    z: 6,
    tooltip: { trigger: "item" },
    markPoint: {
      data: calloutPeligro(ctx, critico.coord, critico.valor, critico.hora),
      tooltip: tooltipMarcadores,
    },
  };
}
