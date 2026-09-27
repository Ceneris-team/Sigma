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
 *   pill completa (rojo sólido con sombra), el resto solo el punto. Con
 *   muchos cruces el resto no lleva punto: se tiñen sus tramos (ver
 *   `MAX_PUNTOS_PELIGRO`).
 *
 * Se distinguen por forma, icono y color, no solo por color.
 */

export type MarkPointItem = NonNullable<
  NonNullable<LineSeriesOption["markPoint"]>["data"]
>[number] & {
  /** Texto del tooltip del marcador (lo lee `tooltipMarcadores`). */
  detalle?: string;
  /** Posición a la que lleva el zoom al hacer clic (flechas de extremo). */
  irA?: number;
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

type LadoVertical = "top" | "bottom";
type Lado = LadoVertical | "left" | "right";
export type Alineado = "left" | "center" | "right";

/**
 * Fracción del eje Y que ocupa la pill de PELIGRO (tres líneas) con su
 * puntero en el gráfico de 5 min / por hora (~72 px de ~340 px de área útil).
 */
export const ALTO_PILL = 0.22;

/** Lo mismo para la pill de Máx / Mín, de dos líneas. */
export const ALTO_PILL_PICO = 0.16;

/**
 * Lo mismo cuando la pill sale inclinada junto a un borde: 40 px de separación
 * más la caja girada 25° (~100 px de ~340), y el rótulo de la ventana de
 * exposición que ocupa la primera línea del recuadro.
 */
export const ALTO_PILL_PICO_DIAGONAL = 0.34;

/**
 * Estira el eje Y lo justo para que la pill del punto crítico quepa en su lado
 * natural: debajo si el dato cruzó por abajo, encima si cruzó por arriba.
 *
 * El otro lado no sirve: es de donde viene la curva, y la pill la tapa. Con el
 * O₂ en 19.5 y el eje empezando en 19 no había sitio debajo y la pill acababa
 * encima de la traza. El aire que se añade cae en la franja fuera de límite,
 * que está vacía.
 *
 * Un eje que no bajaba de cero no se estira a negativos (una concentración
 * negativa en el eje confunde más que una pill de lado): en ese caso se deja
 * igual y la pill se va al costado.
 */
export function reservarPill(
  min: number,
  max: number,
  valor: number,
  bajo: boolean,
  fraccion: number = ALTO_PILL,
): { min: number; max: number } {
  if (!(max > min) || fraccion <= 0 || fraccion >= 1) return { min, max };
  if (bajo) {
    const nuevo = (valor - fraccion * max) / (1 - fraccion);
    if (nuevo >= min || (min >= 0 && nuevo < 0)) return { min, max };
    return { min: nuevo, max };
  }
  const nuevo = (valor - fraccion * min) / (1 - fraccion);
  return nuevo <= max ? { min, max } : { min, max: nuevo };
}

function rgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/**
 * Elige dónde cuelga la pill para que quepa en el área del gráfico.
 *
 * Solo vale el lado preferido (hacia fuera del dato: debajo de un mínimo o de
 * un cruce por abajo, encima de un máximo). El lado contrario es de donde
 * viene la curva y la pill se le echa encima, que es justo lo que pasaba con
 * el 19.5 de O₂. Si el lado preferido no cabe, la pill se va al costado, a la
 * altura del dato.
 */
function ubicar(
  ctx: ContextoMarcador,
  i: number,
  y: number,
  preferido: LadoVertical,
  alto: number,
  /** Si el lado preferido no cabe, probar el opuesto antes que el costado. */
  opuesto = false,
): { lado: Lado; align?: Alineado } {
  const rango = ctx.yMax - ctx.yMin || 1;
  const f = (y - ctx.yMin) / rango;
  // Tolerancia: `reservarPill` deja el sitio justo y el redondeo del eje
  // puede comerse una millonésima.
  const cabe = preferido === "top" ? f + alto <= 1 + 1e-6 : f - alto >= -1e-6;
  const fx = ctx.largo > 1 ? (i - (ctx.inicio ?? 0)) / (ctx.largo - 1) : 0.5;
  const otro: LadoVertical = preferido === "top" ? "bottom" : "top";
  const cabeOtro = otro === "top" ? f + alto <= 1 + 1e-6 : f - alto >= -1e-6;
  const vertical = cabe ? preferido : opuesto && cabeOtro ? otro : null;
  // Al costado que tenga sitio: si el dato está en la mitad derecha del rango
  // visible, la pill se abre hacia la izquierda, y al revés.
  if (!vertical) return { lado: fx > 0.5 ? "left" : "right" };
  const align: Alineado = fx > 0.85 ? "right" : fx < 0.15 ? "left" : "center";
  return { lado: vertical, align };
}

/** Distancia entre el dato y la pill, algo mayor de lado que en vertical. */
function separacionPill(lado: Lado): number {
  return lado === "left" || lado === "right" ? 14 : 10;
}

/**
 * Triángulo que une la pill con el dato (apunta hacia el punto). Solo en
 * vertical: de lado la pill queda pegada al dato y el puntero sobraría.
 */
function puntero(
  coord: [number, number],
  lado: Lado,
  color: string,
  tamPunto: number,
): MarkPointItem[] {
  if (lado !== "top" && lado !== "bottom") return [];
  const sep = tamPunto / 2 + 5;
  const arriba = lado === "top";
  return [
    {
      name: "",
      coord,
      value: "",
      symbol: "triangle",
      symbolSize: [10, 6],
      symbolRotate: arriba ? 180 : 0,
      symbolOffset: [0, arriba ? -sep : sep],
      itemStyle: { color },
      label: { show: false },
      emphasis: { disabled: true },
    },
  ];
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
  const ubicado = ubicar(
    ctx,
    coord[0],
    coord[1],
    esMin ? "bottom" : "top",
    ALTO_PILL_PICO,
    // Un Mín en el suelo del eje (H₂S en 0) no tiene sitio debajo: encima del
    // punto se lee mejor que abierto hacia un costado.
    true,
  );
  const lado = ubicado.lado;
  // De lado la alineación la decide ECharts al colocar la caja; forzarla ahí
  // solo movería el texto dentro de la pill.
  const align =
    lado === "left" || lado === "right"
      ? undefined
      : (alignForzado ?? ubicado.align);
  const tam = 8;
  const icono = esMin ? "▼" : "▲";
  const valorTxt = `${fmtValor(valor)} ${ctx.unidad}`;
  // Pegada a un borde (o apartada de otra pill) la pill no puede ir centrada
  // sobre el dato: sale entera en diagonal desde el punto, inclinada como una
  // flecha, en vez de flotar corrida con un puntero suelto que se leía como
  // un segundo indicador.
  const arriba = lado === "top";
  const diagonal =
    (lado === "top" || lado === "bottom") &&
    (align === "left" || align === "right");
  const haciaDerecha = align === "left";
  // Inclinada "hacia el dato": la punta alta queda sobre el punto y la pill
  // baja alejándose de él (arriba) o sube (abajo). La distancia deja sitio
  // para que el extremo lejano no pise la curva.
  const posicionLabel = diagonal
    ? {
        position: lado,
        align: (haciaDerecha ? "left" : "right") as Alineado,
        verticalAlign: arriba ? ("bottom" as const) : ("top" as const),
        rotate: (haciaDerecha === arriba ? -1 : 1) * 25,
        distance: 40,
      }
    : { position: lado, align, distance: separacionPill(lado) };
  return [
    ...(diagonal ? [] : puntero(coord, lado, color, tam)),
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
        ...posicionLabel,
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
 * Direccional hacia el máx./mín. del periodo que quedó fuera del zoom: una
 * flecha que apunta hacia donde está, a la altura de su valor, con el dato
 * al lado ("◀ Mín 0 ppm · 05:35"). Guía como un indicador de destino: hacia
 * ese lado hay que mover la vista.
 */
export function flechaExtremo(
  ctx: ContextoMarcador,
  coord: [number, number],
  valor: number,
  {
    titulo,
    hora,
    haciaDerecha,
    irA,
  }: {
    titulo: "Máx" | "Mín";
    hora: string;
    haciaDerecha: boolean;
    /** Índice del extremo: el clic centra el zoom ahí. */
    irA: number;
  },
): MarkPointItem {
  const color = titulo === "Mín" ? COLOR_MINIMO : COLOR_PICO;
  const texto = `${titulo} ${fmtValor(valor)} ${ctx.unidad} · ${fmtHora(hora)}`;
  return {
    name: `${titulo} fuera de la vista`,
    coord,
    value: texto,
    irA,
    // "arrow" apunta hacia arriba; girada ±90° apunta al lado del extremo.
    symbol: "arrow",
    symbolSize: [18, 22],
    symbolRotate: haciaDerecha ? -90 : 90,
    itemStyle: {
      color,
      borderColor: FONDO_GRAFICO[ctx.theme],
      borderWidth: 1,
      shadowBlur: 8,
      shadowColor: rgba(color, 0.5),
    },
    emphasis: { disabled: true },
    label: {
      show: true,
      // El texto va detrás de la flecha, hacia dentro del gráfico.
      position: haciaDerecha ? "left" : "right",
      distance: 6,
      formatter: `{tit|${titulo}} {val|${fmtValor(valor)} ${ctx.unidad}}
{hora|${fmtHora(hora)}}`,
      align: haciaDerecha ? "right" : "left",
      lineHeight: 14,
      rich: {
        tit: { color, fontSize: 11, fontWeight: "bold" },
        val: { color: ctx.ink, fontSize: 11, fontWeight: 600 },
        hora: { color: rgba(ctx.ink, 0.7), fontSize: 10 },
      },
    },
    detalle: detalle(
      hora,
      valor,
      ctx,
      `${titulo === "Mín" ? "Mínimo" : "Máximo"} del periodo, fuera del zoom. Clic para ir ahí.`,
    ),
  };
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

/**
 * Lo mismo para la pill, que ya lleva el valor delante: "19.5 %vol · en el
 * límite 19.5" escribía el mismo número dos veces y se leía como si fueran dos
 * cosas distintas.
 */
function contraLimiteCorto(d: {
  magnitud: number;
  bajo: boolean;
  limite: number;
}): string {
  return d.magnitud === 0
    ? "tocó el límite"
    : `${d.bajo ? "bajo" : "sobre"} ${fmtValor(d.limite)}`;
}

/**
 * Hasta cuántos puntos fuera de límite se marcan uno a uno. Por encima, un
 * círculo por bloque tapaba la curva entera (142 en el H₂S del 24-08 con los
 * límites del equipo) y nadie sabía cuál mirar: queda un solo punto, el más
 * crítico, parpadeando con su pill, y el resto se lee por los tramos teñidos
 * de rojo detrás de la curva.
 */
export const MAX_PUNTOS_PELIGRO = 12;

/** Tinte de los tramos fuera de límite cuando no se marcan punto a punto. */
export const TINTE_TRAMO_PELIGRO = rgba(COLOR_PELIGRO, 0.14);

/**
 * Agrupa posiciones fuera de límite en tramos seguidos: `[3, 4, 5, 9]` →
 * `[[3, 5], [9, 9]]`. `seguido` decide si dos vecinas pertenecen al mismo.
 */
export function tramosSeguidos<T>(
  puntos: T[],
  seguido: (anterior: T, actual: T) => boolean,
): Array<[T, T]> {
  const tramos: Array<[T, T]> = [];
  for (const p of puntos) {
    const ultimo = tramos[tramos.length - 1];
    if (ultimo && seguido(ultimo[1], p)) ultimo[1] = p;
    else tramos.push([p, p]);
  }
  return tramos;
}

/** Pulso del punto de PELIGRO: siempre encendido, que se note al primer vistazo. */
export const PULSO_PELIGRO = {
  period: 1.2,
  scale: 4,
  brushType: "stroke" as const,
  number: 3,
};

export interface OpcionesPeligro {
  /** Alineación forzada (anticolisión con otro callout cercano). */
  align?: Alineado;
  /**
   * Cuántos puntos rojos hay en total. Con más de uno se dice en la pill:
   * sin el número no hay forma de saber si dos anillos juntos son dos cruces
   * o un marcador repetido.
   */
  total?: number;
  /** Hora del primer y del último punto rojo, para el rango de la pill. */
  desde?: string;
  hasta?: string;
  /**
   * Si cada punto es un resumen (bloque de 5 min u hora). La curva es el
   * promedio y el punto rojo es la lectura extrema de dentro, así que la pill
   * lo dice: si no, parece un punto suelto que la línea nunca tocó.
   */
  agrupado?: Agrupado;
  /**
   * Qué cuenta el total, si no son lecturas sueltas: en el gráfico de 5 min
   * cada punto rojo es un bloque, aunque el crítico sea una lectura exacta.
   */
  conteo?: Agrupado;
}

export type Agrupado = "bloque" | "hora";

/** "06:39:14", o "06:40" si cae en el minuto exacto. */
export function horaPill(iso: string): string {
  const m = /T(\d{2}):(\d{2}):(\d{2})/.exec(iso);
  if (!m) return iso;
  return m[3] === "00" ? `${m[1]}:${m[2]}` : `${m[1]}:${m[2]}:${m[3]}`;
}

/** Qué cuenta cada punto rojo, en plural. */
function nombrePuntos(agrupado?: Agrupado): string {
  return agrupado === "bloque"
    ? "bloques"
    : agrupado === "hora"
      ? "horas"
      : "lecturas";
}

/**
 * Primera línea de la pill: rótulo y, con varios puntos rojos, cuántos son y
 * entre qué horas. Compartida con los gráficos de exposición.
 */
export function cabeceraPeligro(
  total: number,
  desde: string,
  hasta: string,
  conteo?: Agrupado,
): string {
  // Letter-spacing simulado con espacios finos (el rich text no lo soporta).
  const rotulo = "PELIGRO".split("").join(" ");
  const rango = desde === hasta ? desde : `${desde}–${hasta}`;
  const cuenta =
    total > 1
      ? ` {cnt|· ${total} ${nombrePuntos(conteo)} fuera · ${rango}}`
      : "";
  return `{ico|⚠} {tit|${rotulo}}${cuenta}`;
}

/**
 * Callout de alerta (PELIGRO): pill roja sólida con sombra sobre el punto.
 *
 * El punto lo dibuja `serieAlertas` con su anillo pulsante; aquí el símbolo es
 * solo un ancla invisible. Pintar otro círculo encima duplicaba el marcador
 * del punto crítico y tapaba el pulso.
 */
export function calloutPeligro(
  ctx: ContextoMarcador,
  coord: [number, number],
  valor: number,
  hora: string,
  {
    align: alignForzado,
    total = 1,
    desde = hora,
    hasta = hora,
    agrupado,
    conteo = agrupado,
  }: OpcionesPeligro = {},
): MarkPointItem[] {
  const d = desviacion(valor, ctx.umbral);
  if (!d) return [];
  const { lado, align: alignAuto } = ubicar(
    ctx,
    coord[0],
    coord[1],
    d.bajo ? "bottom" : "top",
    ALTO_PILL,
  );
  const align =
    lado === "left" || lado === "right"
      ? undefined
      : (alignForzado ?? alignAuto);
  const tam = 10;
  const contra = contraLimite(d);
  const linea2 = `${fmtValor(valor)} ${ctx.unidad} · ${contraLimiteCorto(d)}`;
  const extremo = d.bajo ? "más baja" : "más alta";
  const deDonde =
    agrupado === "bloque"
      ? ` · la ${extremo} del bloque`
      : agrupado === "hora"
        ? ` · la ${extremo} de esa hora`
        : "";
  const linea3 = `${horaPill(hora)}${deDonde}`;
  const cabecera = cabeceraPeligro(
    total,
    horaPill(desde),
    horaPill(hasta),
    conteo,
  );
  return [
    ...puntero(coord, lado, COLOR_PELIGRO, tam),
    {
      name: "PELIGRO",
      coord,
      value: linea2,
      // Ancla transparente por color y no por `opacity: 0`: la etiqueta hereda
      // la opacidad del símbolo, así que la pill salía invisible y solo se
      // veía su sombra roja difuminada, como un segundo punto encima del
      // de verdad.
      symbol: "circle",
      symbolSize: 1,
      itemStyle: { color: "transparent", borderWidth: 0 },
      emphasis: { disabled: true },
      label: {
        show: true,
        position: lado,
        align,
        distance: separacionPill(lado) + tam / 2,
        formatter: `${cabecera}\n{val|${linea2}}\n{hor|${linea3}}`,
        backgroundColor: COLOR_PELIGRO,
        borderRadius: 8,
        padding: [5, 9],
        lineHeight: 15,
        shadowBlur: 12,
        shadowColor: "rgba(239, 68, 68, 0.5)",
        rich: {
          ico: { color: "#ffffff", fontSize: 11 },
          tit: { color: "#ffffff", fontSize: 10, fontWeight: "bold" },
          cnt: { color: "rgba(255, 255, 255, 0.85)", fontSize: 10 },
          val: { color: "#ffffff", fontSize: 11 },
          hor: { color: "rgba(255, 255, 255, 0.85)", fontSize: 10 },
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
 * El punto que se lleva el callout: el que más se desvió de su límite. Se
 * expone porque el gráfico tiene que saber dónde va a caer la pill roja antes
 * de colocar las de máximo y mínimo, que si no se le montan encima.
 */
export function criticoPeligro(
  puntos: PuntoPeligro[],
  u: Umbral,
): PuntoPeligro | null {
  if (puntos.length === 0) return null;
  return puntos.reduce((a, b) =>
    (desviacion(b.valor, u)?.magnitud ?? 0) >
    (desviacion(a.valor, u)?.magnitud ?? 0)
      ? b
      : a,
  );
}

/**
 * Serie de alertas: anillo pulsante en cada punto fuera de límite y callout
 * completo solo en el más crítico (mayor desviación respecto a su límite).
 * Con más de `MAX_PUNTOS_PELIGRO` solo queda el crítico, y los tramos fuera
 * de límite se tiñen de rojo en vertical (el eje X es de categorías: cada
 * posición ocupa de −0.5 a +0.5 alrededor de su índice).
 */
export function serieAlertas(
  ctx: ContextoMarcador,
  puntos: PuntoPeligro[],
  align?: Alineado,
  agrupado?: Agrupado,
  conteo?: Agrupado,
): EffectScatterSeriesOption | null {
  const critico = criticoPeligro(puntos, ctx.umbral);
  if (!critico) return null;
  const resumido = puntos.length > MAX_PUNTOS_PELIGRO;
  const tramos = resumido
    ? tramosSeguidos(
        puntos.map((p) => p.coord[0]),
        (a, b) => b - a <= 1,
      )
    : [];
  return {
    name: "Alertas",
    type: "effectScatter",
    // El ripple necesita el reloj de animación aunque el resto del gráfico
    // se pinte sin transiciones.
    animation: true,
    data: (resumido ? [critico] : puntos).map((p) => ({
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
    itemStyle: {
      color: COLOR_PELIGRO,
      borderColor: FONDO_GRAFICO[ctx.theme],
      borderWidth: 2,
    },
    symbolSize: resumido ? 12 : 10,
    rippleEffect: PULSO_PELIGRO,
    showEffectOn: "render",
    z: 6,
    tooltip: { trigger: "item" },
    markArea: resumido
      ? {
          silent: true,
          data: tramos.map(([a, b]) => [
            {
              xAxis: a - 0.5,
              itemStyle: { color: TINTE_TRAMO_PELIGRO },
              label: { show: false },
            },
            { xAxis: b + 0.5 },
          ]),
        }
      : undefined,
    markPoint: {
      data: calloutPeligro(ctx, critico.coord, critico.valor, critico.hora, {
        align,
        total: puntos.length,
        desde: puntos[0].hora,
        hasta: puntos[puntos.length - 1].hora,
        agrupado,
        conteo,
      }),
      tooltip: tooltipMarcadores,
    },
  };
}
