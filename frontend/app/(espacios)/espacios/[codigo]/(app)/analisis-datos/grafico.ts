import type { LineSeriesOption } from "echarts/charts";
import type { Serie, Umbral } from "@/modules/monitoreo/analisis-datos.api";
import type { EChartOption } from "@/components/cerro-verde/EChart";
import {
  aFecha,
  escaparHtml,
  fmtCambio,
  fmtDia,
  fmtHora,
  fmtMinutos,
  fmtValor,
} from "./formato";
import { nombreSigla } from "./siglas";
import type { EscalaEje } from "./ui";
import {
  COLOR_MINIMO,
  COLOR_PICO,
  calloutPico,
  flechaExtremo,
  criticoPeligro,
  desviacion,
  MAX_PUNTOS_PELIGRO,
  ALTO_PILL_PICO,
  ALTO_PILL_PICO_DIAGONAL,
  reservarPill,
  serieAlertas,
  tooltipMarcadores,
  type Alineado,
  type ContextoMarcador,
  type MarkPointItem,
  type PuntoPeligro,
} from "./marcadores";
import { esDelEquipo, minimoDelEstandar, rotulosLimites } from "./limites";

/**
 * Gráfico «Por hora» de Análisis de datos: promedio de cada hora con banda
 * mín–máx. La lectura tal como llegó, sin agrupar, se dibuja en
 * `grafico-exposicion.ts` (`LecturaInstantanea`).
 *
 * El eje X es de categorías: solo las posiciones con dato ocupan sitio y un
 * periodo sin medición se comprime a una única posición (franja gris, "⋯" en
 * el eje, duración en el tooltip). Todo lo que depende del rango visible
 * (escala del eje Y, símbolos, callouts de máx/mín, densidad de etiquetas) se
 * recalcula con la `ventana` de zoom, así que la opción se reconstruye en
 * cada zoom.
 */

export type Tema = "light" | "dark";

/** Rango visible en tiempo: `desde` inclusivo, `hasta` exclusivo (ISO local). */
export interface Ventana {
  desde: string;
  hasta: string;
}

export interface PosDato {
  tipo: "dato";
  /** Inicio de la hora, `YYYY-MM-DDTHH:mm:ss`. */
  clave: string;
  prom: number | null;
  min: number | null;
  max: number | null;
  lecturas: number;
  intervalos: number;
  cambio: number | null;
  inflexion: boolean;
  fueraLimite: boolean;
  justificacion: string | null;
}

export interface PosHueco {
  tipo: "hueco";
  /** Inicio del periodo sin medición (para ordenar con los datos). */
  clave: string;
  minutos: number;
  /** Empezó con el "Logged off" del equipo; si no, estuvo encendido sin grabar. */
  apagado: boolean;
}

export type Posicion = PosDato | PosHueco;

type MarkLineData = NonNullable<
  NonNullable<LineSeriesOption["markLine"]>["data"]
>;
type MarkAreaData = NonNullable<
  NonNullable<LineSeriesOption["markArea"]>["data"]
>;

/** Colores validados en ambos fondos (#ffffff y #192121); no cambiar a ojo. */
export const COLORES = {
  light: {
    promedio: "#2a78d6",
    limite: "#dc2626",
    exposicion: "#b45309",
    fueraLimite: "rgba(220, 38, 38, 0.06)",
    rango: "rgba(42, 120, 214, 0.16)",
    rangoLeyenda: "rgba(42, 120, 214, 0.35)",
    rafaga: "rgba(8, 145, 178, 0.20)",
    hueco: "rgba(107, 114, 128, 0.10)",
    grid: "#e5e7eb",
    eje: "#6b7280",
    ink: "#111827",
    fondoTooltip: "#ffffff",
  },
  dark: {
    promedio: "#5aa2f0",
    limite: "#f87171",
    exposicion: "#fbbf24",
    fueraLimite: "rgba(248, 113, 113, 0.08)",
    rango: "rgba(90, 162, 240, 0.20)",
    rangoLeyenda: "rgba(90, 162, 240, 0.45)",
    rafaga: "rgba(34, 211, 238, 0.20)",
    hueco: "rgba(143, 163, 163, 0.12)",
    grid: "#2c3435",
    eje: "#8fa3a3",
    ink: "#dce4e4",
    fondoTooltip: "#232b2c",
  },
};

const MIN_MS = 60_000;

/** Máximo de puntos visibles con símbolo en cada posición. */
const MAX_PUNTOS_CON_SIMBOLO = 48;

/** Date → `YYYY-MM-DDTHH:mm:ss` en hora local, el mismo formato que usa el backend. */
export function isoLocal(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export function sumarMinutos(iso: string, minutos: number): string {
  return isoLocal(new Date(aFecha(iso).getTime() + minutos * MIN_MS));
}

/** Duración (min) de una posición del eje: una hora. */
export const MIN_POR_POSICION = 60;

/** Último índice cuya clave ISO es < `iso` (las claves van ordenadas). */
function indiceAntes(claves: string[], iso: string): number {
  let r = -1;
  for (let i = 0; i < claves.length; i++) {
    if (claves[i] < iso) r = i;
    else break;
  }
  return r;
}

/** Último índice cuya clave ISO es ≤ `iso`. */
function indiceHasta(claves: string[], iso: string): number {
  let r = -1;
  for (let i = 0; i < claves.length; i++) {
    if (claves[i] <= iso) r = i;
    else break;
  }
  return r;
}

function fmtDiaCorto(iso: string): string {
  return aFecha(iso).toLocaleDateString("es-PE", {
    day: "2-digit",
    month: "short",
  });
}

// ── Posiciones ───────────────────────────────────────────────────────────────

/**
 * Con qué valor se sale de límite esta posición, o `null` si no se sale.
 *
 * Mira los extremos antes que el promedio. Una hora puede contener una
 * excursión más corta que ella misma: su promedio queda dentro y aun así hubo
 * un instante fuera. El valor que
 * devuelve es el que se pinta en rojo y el que lleva el callout de PELIGRO,
 * así que tiene que ser el que de verdad cruzó.
 */
function valorFueraDeLimite(
  p: Pick<PosDato, "prom" | "min" | "max">,
  u: Umbral,
): number | null {
  for (const v of [p.max, p.min, p.prom])
    if (v !== null && desviacion(v, u) !== null) return v;
  return null;
}

export function construirPosiciones(serie: Serie): Posicion[] {
  const u = serie.umbral;
  const conDato = serie.horas.filter((h) => h.lecturas > 0);
  const out: Posicion[] = [];
  for (let i = 0; i < conDato.length; i++) {
    const h = conDato[i];
    if (i > 0) {
      const vacias =
        Math.round(
          (aFecha(h.hora).getTime() - aFecha(conDato[i - 1].hora).getTime()) /
            3_600_000,
        ) - 1;
      if (vacias > 0) {
        const desde = conDato[i - 1].hora;
        out.push({
          tipo: "hueco",
          clave: sumarMinutos(desde, 60),
          minutos: vacias * 60,
          apagado: serie.huecos.some(
            (x) => x.apagado && x.inicio >= desde && x.inicio < h.hora,
          ),
        });
      }
    }
    out.push({
      tipo: "dato",
      clave: h.hora,
      prom: h.promedio,
      min: h.minimo,
      max: h.maximo,
      lecturas: h.lecturas,
      intervalos: h.intervalos,
      cambio: h.cambio,
      inflexion: h.inflexion,
      // La marca de la hora viene del backend, evaluada con el estándar; con
      // los límites del equipo se reevalúa aquí para que el rojo siga a las
      // líneas que se ven.
      fueraLimite: esDelEquipo(u)
        ? valorFueraDeLimite(
            { prom: h.promedio, min: h.minimo, max: h.maximo },
            u,
          ) !== null
        : h.fueraLimite,
      justificacion: h.justificacion,
    });
  }
  return out;
}

/**
 * Ventana del mismo ancho que la actual, centrada en la posición `i`: lo que
 * hace el clic en una flecha de extremo.
 */
export function ventanaCentradaEn(
  posiciones: Posicion[],
  ventana: Ventana | null,
  i: number,
  duracionMin: number,
): Ventana | null {
  const n = posiciones.length;
  if (n === 0 || i < 0 || i >= n) return ventana;
  const { i0, i1 } = rangoVisible(posiciones, ventana);
  const ancho = i1 - i0;
  const desde = Math.max(0, Math.min(n - 1 - ancho, i - Math.floor(ancho / 2)));
  const hasta = Math.min(n - 1, desde + ancho);
  return {
    desde: posiciones[desde].clave,
    hasta: sumarMinutos(posiciones[hasta].clave, duracionMin),
  };
}

/** Índices visibles (inclusivos) de la ventana sobre las posiciones. */
export function rangoVisible(
  posiciones: Posicion[],
  ventana: Ventana | null,
): { i0: number; i1: number } {
  const n = posiciones.length;
  if (n === 0) return { i0: 0, i1: -1 };
  if (!ventana) return { i0: 0, i1: n - 1 };
  const claves = posiciones.map((p) => p.clave);
  const i0 = Math.max(0, indiceHasta(claves, ventana.desde));
  let i1 = indiceAntes(claves, ventana.hasta);
  if (i1 < i0) i1 = i0;
  return { i0, i1 };
}

// ── Eje Y ────────────────────────────────────────────────────────────────────

/**
 * Paso "redondo" (1, 2 o 5 × 10ⁿ) para unas ocho divisiones del eje.
 */
function pasoEje(span: number): number {
  const bruto = Math.max(span, 1e-6) / 8;
  const exp = 10 ** Math.floor(Math.log10(bruto));
  const n = bruto / exp;
  return (n <= 1.5 ? 1 : n <= 3 ? 2 : n <= 7 ? 5 : 10) * exp;
}

/**
 * Cierra el eje en múltiplos del paso. Con los extremos sin redondear, la
 * marca del borde (20.94) cae junto a la redonda de al lado (20.9) y las dos
 * etiquetas se pisan.
 */
function ajustarEje(
  lo: number,
  hi: number,
): { yMin: number; yMax: number; intervalo: number } {
  const intervalo = pasoEje(hi - lo);
  const redondo = (v: number) => Number(v.toFixed(6));
  return {
    yMin: redondo(Math.floor(lo / intervalo) * intervalo),
    yMax: redondo(Math.ceil(hi / intervalo) * intervalo),
    intervalo,
  };
}

/**
 * Fracción del límite más bajo a partir de la cual "auto" dibuja los límites.
 * Por debajo, la curva quedaría aplastada contra el suelo (H₂S del 24/08: pico
 * 1 ppm frente a Acción 10 ppm) y el margen ya lo dice el texto "% del límite".
 */
export const CERCA_DEL_LIMITE = 0.3;

/**
 * Escala del modo "auto": "limites" si el gas se acercó a su límite, "datos"
 * si estuvo lejos. Un gas con límite inferior (O₂) vive entre sus dos límites,
 * así que los dibuja siempre: su curva no queda aplastada.
 */
export function escalaAutomatica(serie: Serie): EscalaEje {
  const u = serie.umbral;
  if (u.limiteInferior !== null && u.limiteInferior > 0) return "limites";
  const superiores = [u.limiteSuperior, u.evacuacion].filter(
    (l): l is number => l !== null && l > 0,
  );
  const pico = serie.exposicion.pico?.valor;
  if (superiores.length === 0 || pico === undefined) return "datos";
  return pico >= CERCA_DEL_LIMITE * Math.min(...superiores)
    ? "limites"
    : "datos";
}

/**
 * Rango del eje Y según la escala elegida:
 * - "limites": dato + todos los límites del gas. Si la curva queda pegada al
 *   suelo, ese es justo el mensaje: la jornada estuvo lejos del límite. Antes
 *   se dejaban fuera los que "aplastaban" la serie y en H₂S la escala
 *   Límites terminaba sin Acción ni Evacuación.
 * - "datos": solo el dato medido.
 * - "variacion": el grueso del dato (percentiles 10–90) ampliado; las
 *   lecturas fuera de límite siempre entran en el eje.
 */
function rangoEje(
  valores: number[],
  u: Umbral,
  escala: EscalaEje,
): { yMin: number; yMax: number; intervalo?: number } {
  if (valores.length === 0) return { yMin: 0, yMax: 1 };
  if (escala === "variacion" && valores.length >= 4) {
    const orden = [...valores].sort((a, b) => a - b);
    const q = (pct: number) => orden[Math.round(pct * (orden.length - 1))];
    let lo = q(0.1);
    let hi = q(0.9);
    if (hi - lo < 0.05) {
      const m = (hi + lo) / 2;
      lo = m - 0.05;
      hi = m + 0.05;
    }
    const margen = (hi - lo) * 0.35;
    lo -= margen;
    hi += margen;
    const bajo = valores.filter(
      (v) => u.limiteInferior !== null && v <= u.limiteInferior,
    );
    const sobre = valores.filter(
      (v) => u.limiteSuperior !== null && v >= u.limiteSuperior,
    );
    if (bajo.length) lo = Math.min(lo, Math.min(...bajo) - (hi - lo) * 0.08);
    if (sobre.length) hi = Math.max(hi, Math.max(...sobre) + (hi - lo) * 0.08);
    return sinNegativos(ajustarEje(lo, hi), orden[0]);
  }
  const datoMin = Math.min(...valores);
  const datoMax = Math.max(...valores);
  let yMin = datoMin;
  let yMax = datoMax;
  if (escala === "limites") {
    for (const l of [
      u.limiteInferior,
      u.limiteSuperior,
      u.evacuacion,
      u.holgura,
      u.stel,
      u.twa,
    ]) {
      if (l === null) continue;
      yMin = Math.min(yMin, l);
      yMax = Math.max(yMax, l);
    }
  }
  const margen = Math.max((yMax - yMin) * 0.12, 0.1);
  return sinNegativos(ajustarEje(yMin - margen, yMax + margen), datoMin);
}

/**
 * Una concentración no baja de 0: si el dato no es negativo, el aire del eje
 * tampoco lo es. Con H₂S en 0 el eje llegaba a −1 ppm y parecía que el gas
 * pudiera marcar eso.
 */
function sinNegativos<T extends { yMin: number; yMax: number }>(
  eje: T,
  datoMin: number,
): T {
  return datoMin >= 0 && eje.yMin < 0 ? { ...eje, yMin: 0 } : eje;
}

/**
 * Líneas de límite: finas y discontinuas, con etiqueta pequeña al extremo
 * derecho. Un límite que quedó fuera del eje se anuncia pegado al borde con
 * ↑/↓ en vez de estirar el eje.
 */
function lineasLimite(
  u: Umbral,
  unidad: string,
  yMin: number,
  yMax: number,
  colores: (typeof COLORES)["light"],
): MarkLineData {
  const lineas: MarkLineData = [];
  const arriba: string[] = [];
  const abajo: string[] = [];
  // Los límites que caben se agrupan por altura antes de dibujarse: en SO₂ la
  // acción y el TWA valen los dos 2 ppm, y dos markLine a la misma altura
  // pintan la raya dos veces y escriben una etiqueta encima de la otra.
  const dentro = new Map<
    number,
    { nombres: string[]; color: string; tenue: boolean }
  >();
  const agregar = (
    nombre: string,
    corto: string,
    valor: number | null,
    color: string,
    // El aviso previo va punteado y a media tinta: no es normativo y no debe
    // competir con el punto de ajuste ni con la línea de evacuación.
    tenue = false,
  ) => {
    if (valor === null) return;
    if (valor > yMax) return void arriba.push(`${corto} ${fmtValor(valor)} ↑`);
    if (valor < yMin) return void abajo.push(`${corto} ${fmtValor(valor)} ↓`);
    const grupo = dentro.get(valor);
    if (!grupo)
      return void dentro.set(valor, { nombres: [nombre], color, tenue });
    grupo.nombres.push(nombre);
    // Manda el más grave de los que comparten altura: el aviso deja de ser
    // tenue si resulta que coincide con un punto de ajuste.
    if (!tenue && grupo.tenue) {
      grupo.color = color;
      grupo.tenue = false;
    }
  };
  // Los tres niveles de SSOst0026 §6.1.5.A, de menos a más grave.
  agregar("Aviso", "Aviso", u.holgura, colores.eje, true);
  // Los rótulos ya dicen el lado («Mínimo»/«Máximo», o la columna del export
  // con los del equipo); solo si los dos se llamaran igual haría falta añadirlo.
  const r = rotulosLimites(u);
  const lado = (largo: string, corto: string) =>
    esDelEquipo(u) || r.minimo !== r.maximo
      ? { largo: "", corto: "" }
      : { largo, corto };
  const mn = lado(" (mín.)", " mín.");
  const mx = lado(" (máx.)", " máx.");
  const { exposicion } = colores;
  agregar(r.minimo + mn.largo, r.minimo + mn.corto, u.limiteInferior, exposicion);
  agregar(r.maximo + mx.largo, r.maximo + mx.corto, u.limiteSuperior, exposicion);
  agregar(r.evacuacion, r.evacuacion, u.evacuacion, colores.limite);
  agregar("STEL", "STEL", u.stel, colores.exposicion);
  agregar("TWA", "TWA", u.twa, colores.exposicion);
  for (const [valor, g] of dentro)
    lineas.push({
      name: `${g.nombres.join(" · ")} ${fmtValor(valor)} ${unidad}`,
      yAxis: valor,
      lineStyle: {
        color: g.color,
        type: g.tenue ? "dotted" : "dashed",
        width: 1,
        opacity: g.tenue ? 0.65 : 1,
      },
      label: {
        show: true,
        formatter: "{b}",
        position: "insideEndTop",
        color: g.color,
        fontSize: 10,
        opacity: g.tenue ? 0.65 : 1,
      },
    });
  const borde = (textos: string[], y: number, arribaDelEje: boolean) => ({
    name: textos.join(" · "),
    yAxis: y,
    lineStyle: {
      color: colores.limite,
      type: "dotted" as const,
      width: 1,
      opacity: 0.6,
    },
    label: {
      show: true,
      formatter: "{b}",
      position: arribaDelEje
        ? ("insideEndBottom" as const)
        : ("insideEndTop" as const),
      color: colores.limite,
      fontSize: 10,
      fontWeight: "bold" as const,
    },
  });
  if (arriba.length) lineas.push(borde(arriba, yMax, true));
  if (abajo.length) lineas.push(borde(abajo, yMin, false));
  return lineas;
}

/**
 * Ventanas de exposición medidas: el cuarto de hora del STEL y el día del
 * TWA. Solo si el gas se evalúa por exposición y el backend las calculó.
 */
function areasExposicion(
  serie: Serie,
  claves: string[],
  unidad: string,
  colores: (typeof COLORES)["light"],
): MarkAreaData {
  const expo = serie.exposicion;
  const areas: MarkAreaData = [];
  if (!expo.aplicaExposicion) return areas;
  // El STEL es la ventana de 15 min con más gas, así que casi siempre contiene
  // el pico, y su rótulo sobre la franja chocaba con la pill del Máx. Con TWA
  // los dos van en un solo rótulo arriba a la izquierda; la franja sigue
  // marcando dónde cayó el STEL.
  const etiqueta = (texto: string) => ({
    show: true,
    formatter: texto,
    position: "insideTopLeft" as const,
    color: colores.exposicion,
    fontSize: 10,
  });
  const textoStel = expo.stel
    ? `${nombreSigla("STEL")} · ${fmtValor(expo.stel.valor)} ${unidad} (${expo.stel.inicio.slice(11, 16)}–${sumarMinutos(expo.stel.inicio, 15).slice(11, 16)})${expo.stel.confiable ? "" : " (parcial)"}`
    : null;
  let stelEnTwa = false;
  if (expo.twa) {
    const i0 = claves.findIndex((c) => c.startsWith(expo.twa!.fecha));
    const i1 = indiceHasta(claves, `${expo.twa.fecha}T23:59:59`);
    stelEnTwa = i0 >= 0 && i1 >= i0 && textoStel !== null;
    if (i0 >= 0 && i1 >= i0)
      areas.push([
        {
          xAxis: i0,
          itemStyle: { color: colores.exposicion, opacity: 0.06 },
          label: etiqueta(
            `${nombreSigla("TWA")} · ${fmtDia(expo.twa.fecha)} · ${fmtValor(expo.twa.valor)} ${unidad}${expo.twa.confiable ? "" : " (parcial)"}${stelEnTwa ? `   ·   ${textoStel}` : ""}`,
          ),
        },
        { xAxis: i1 },
      ]);
  }
  if (expo.stel) {
    const i0 = Math.max(0, indiceHasta(claves, expo.stel.inicio));
    const i1 = indiceHasta(claves, sumarMinutos(expo.stel.inicio, 15));
    if (i1 >= i0)
      areas.push([
        {
          xAxis: i0,
          itemStyle: { color: colores.exposicion, opacity: 0.18 },
          label: stelEnTwa ? { show: false } : etiqueta(textoStel!),
        },
        { xAxis: i1 },
      ]);
  }
  return areas;
}

/** Primera posición con dato de su día (mirando la posición con dato previa). */
function esInicioDia(posiciones: Posicion[], i: number): boolean {
  const p = posiciones[i];
  if (!p || p.tipo !== "dato") return false;
  for (let j = i - 1; j >= 0; j--) {
    const q = posiciones[j];
    if (q.tipo === "dato") return q.clave.slice(0, 10) !== p.clave.slice(0, 10);
  }
  return true;
}

/** Las posiciones con dato que caen dentro de la ventana visible. */
function datosEnVentana(
  posiciones: Posicion[],
  ventana: Ventana | null,
): {
  i0: number;
  i1: number;
  largoVisible: number;
  datosVisibles: DatoVisible[];
} {
  const { i0, i1 } = rangoVisible(posiciones, ventana);
  const datosVisibles: DatoVisible[] = [];
  for (let i = i0; i <= i1; i++) {
    const p = posiciones[i];
    if (p?.tipo === "dato") datosVisibles.push({ i, p });
  }
  return { i0, i1, largoVisible: Math.max(1, i1 - i0 + 1), datosVisibles };
}

type DatoVisible = { i: number; p: PosDato };

type ExtremoFuera = { i: number; v: number; haciaDerecha: boolean };

/**
 * Máx. y mín. del periodo entero que quedaron fuera del zoom, para señalar
 * con una flecha hacia dónde están. Solo cuando la vista no los reemplaza: si
 * lo visible llega al mismo valor, su pin ya lo dice. En un tramo plano sí se
 * señalan aunque empaten (todo en 0 no tiene un punto que marcar).
 */
function extremosFueraDeVentana(
  posiciones: Posicion[],
  i0: number,
  i1: number,
  vMax: number,
  vMin: number,
): {
  max: ExtremoFuera | null;
  min: ExtremoFuera | null;
  /** El mínimo del periodo cae dentro de la vista. */
  minDentro: boolean;
} {
  let gMax: { i: number; v: number } | null = null;
  let gMin: { i: number; v: number } | null = null;
  posiciones.forEach((p, i) => {
    if (p.tipo !== "dato") return;
    const hi = p.max;
    const lo = p.min;
    if (hi !== null && (!gMax || hi > gMax.v)) gMax = { i, v: hi };
    if (lo !== null && (!gMin || lo < gMin.v)) gMin = { i, v: lo };
  });
  const plano = vMax === vMin;
  const fuera = (
    g: { i: number; v: number } | null,
    peorQueVisible: boolean,
  ): ExtremoFuera | null =>
    g && (g.i < i0 || g.i > i1) && (peorQueVisible || plano)
      ? { ...g, haciaDerecha: g.i > i1 }
      : null;
  const max = gMax as { i: number; v: number } | null;
  const min = gMin as { i: number; v: number } | null;
  return {
    max: fuera(max, max !== null && max.v > vMax),
    min: fuera(min, min !== null && min.v < vMin),
    minDentro: min !== null && min.i >= i0 && min.i <= i1,
  };
}

/** Lo que el eje Y tiene que cubrir: la banda mín–máx entera. */
function valoresDelEje(datosVisibles: DatoVisible[]) {
  return datosVisibles
    .flatMap(({ p }) => [p.min, p.max])
    .filter((v): v is number => v !== null && Number.isFinite(v));
}

/**
 * Qué acabó dibujando el gráfico. La clave de abajo se construía a partir de
 * lo que el gas *tiene* configurado, y por eso en una jornada limpia prometía
 * cosas que no estaban: rayas de límite que no cupieron en el eje, el tinte
 * rojo de la zona prohibida o el punto de PELIGRO. Quien lee la clave y no las
 * encuentra acaba dudando del gráfico, así que se le dice solo lo que hay.
 */
export interface ElementosGrafico {
  /** Límites con raya propia dentro del recuadro. */
  accionMin: boolean;
  accionMax: boolean;
  /** El gas tiene mínimo y máximo (O₂): las dos rayas son «Mínimo» y «Máximo». */
  dosCotas: boolean;
  evacuacion: boolean;
  aviso: boolean;
  stelTwa: boolean;
  /** Las rayas son los límites que trae el equipo, no los del estándar. */
  limitesDelEquipo: boolean;
  /** Con los del equipo, el mínimo es el del estándar: el export no trae uno. */
  minimoDelEstandar: boolean;
  /** Límites que no cupieron y se anuncian pegados al borde con ↑/↓. */
  limitesEnElBorde: boolean;
  /** El máx./mín. del periodo tampoco cupo y se anuncia igual. */
  extremosEnElBorde: boolean;
  /** Pines ▲/▼ del máximo y el mínimo visibles. */
  pines: boolean;
  /** Flechas ◀/▶ hacia el máx./mín. del periodo que quedó fuera del zoom. */
  flechasExtremos: boolean;
  /** Alguna posición quedó fuera de límite: sale en rojo. */
  peligro: boolean;
  /**
   * Son tantas que no se marcan una a una: solo el punto crítico, y el resto
   * como tramos teñidos (ver `MAX_PUNTOS_PELIGRO`).
   */
  peligroEnTramos: boolean;
  /** Tinte rojo de la franja prohibida. */
  zonaFueraLimite: boolean;
  huecos: boolean;
  cambioDeDia: boolean;
  ventanasExposicion: boolean;
}

export function elementosGrafico({
  serie,
  posiciones,
  escala,
  ventana,
}: Omit<ParamsOpcion, "theme" | "unidad">): ElementosGrafico {
  const u = serie.umbral;
  const { i0, i1, datosVisibles } = datosEnVentana(posiciones, ventana);
  const { yMin, yMax } = rangoEje(valoresDelEje(datosVisibles), u, escala);
  const cabe = (v: number | null) => v !== null && v >= yMin && v <= yMax;
  const fuera = (v: number | null) => v !== null && (v < yMin || v > yMax);
  const extremos = datosVisibles.flatMap(({ p }) => [p.max, p.min]);
  const visibles = extremos.filter(
    (v): v is number => v !== null && Number.isFinite(v),
  );
  const vMax = visibles.length ? Math.max(...visibles) : null;
  const vMin = visibles.length ? Math.min(...visibles) : null;
  const sano = (v: number | null) => v !== null && desviacion(v, u) === null;
  const expo = serie.exposicion;
  return {
    accionMin: cabe(u.limiteInferior),
    limitesDelEquipo: esDelEquipo(u),
    minimoDelEstandar: minimoDelEstandar(u),
    accionMax: cabe(u.limiteSuperior),
    dosCotas: u.limiteInferior !== null && u.limiteSuperior !== null,
    evacuacion: cabe(u.evacuacion),
    aviso: cabe(u.holgura),
    stelTwa: cabe(u.stel) || cabe(u.twa),
    limitesEnElBorde: [
      u.holgura,
      u.limiteInferior,
      u.limiteSuperior,
      u.evacuacion,
      u.stel,
      u.twa,
    ].some(fuera),
    extremosEnElBorde:
      (vMax !== null && fuera(vMax)) || (vMin !== null && fuera(vMin)),
    pines:
      vMax !== vMin &&
      ((sano(vMax) && cabe(vMax)) || (sano(vMin) && cabe(vMin))),
    flechasExtremos: (() => {
      if (!ventana || vMax === null || vMin === null) return false;
      const f = extremosFueraDeVentana(posiciones, i0, i1, vMax, vMin);
      return f.max !== null || f.min !== null;
    })(),
    // Mismo criterio que `puntosPeligro`: la hora se marca por su extremo
    // aunque su promedio no cruce nada.
    peligro: datosVisibles.some(({ p }) => valorFueraDeLimite(p, u) !== null),
    peligroEnTramos:
      posiciones.filter(
        (p) => p.tipo === "dato" && valorFueraDeLimite(p, u) !== null,
      ).length > MAX_PUNTOS_PELIGRO,
    zonaFueraLimite:
      (u.limiteSuperior !== null && u.limiteSuperior < yMax) ||
      (u.limiteInferior !== null && u.limiteInferior > yMin),
    huecos: posiciones.some((p) => p.tipo === "hueco"),
    cambioDeDia: posiciones.some((_, i) => i > 0 && esInicioDia(posiciones, i)),
    // Las ventanas se dibujan si el backend las calculó; que su tramo caiga o
    // no dentro del zoom lo decide ECharts, no hace falta afinar más.
    ventanasExposicion:
      expo.aplicaExposicion && (expo.twa !== null || expo.stel !== null),
  };
}

// ── Opción ───────────────────────────────────────────────────────────────────

export interface ParamsOpcion {
  serie: Serie;
  posiciones: Posicion[];
  theme: Tema;
  unidad: string;
  escala: EscalaEje;
  ventana: Ventana | null;
}

export function construirOpcion({
  serie,
  posiciones,
  theme,
  unidad,
  escala,
  ventana,
}: ParamsOpcion): EChartOption {
  const colores = COLORES[theme];
  const u = serie.umbral;
  const n = posiciones.length;
  const claves = posiciones.map((p) => p.clave);
  const indicePorClave = new Map(claves.map((c, i) => [c, i]));
  const { i0, i1, largoVisible, datosVisibles } = datosEnVentana(
    posiciones,
    ventana,
  );
  const valoresEje = valoresDelEje(datosVisibles);

  // ── Alertas: cada posición fuera de límite en rojo; callout en la crítica ──
  const puntosPeligro: PuntoPeligro[] = posiciones.flatMap((p, i) => {
    if (p.tipo !== "dato") return [];
    const v = valorFueraDeLimite(p, u);
    if (v === null) return [];
    return [{ coord: [i, v] as [number, number], valor: v, hora: p.clave }];
  });
  const critico = criticoPeligro(puntosPeligro, u);

  // El eje deja sitio a la pill roja en su lado natural (ver `reservarPill`),
  // solo si el punto crítico está a la vista: si no, la pill no se dibuja.
  //
  // Lo mismo con las pills de Máx (encima) y Mín (debajo). Sin sitio debajo, el
  // Mín se abría encima y, si caía cerca del Máx, se montaban: O₂ del 24-08,
  // Máx 20.8 y Mín 19.76 a pocos minutos, con el eje empezando en 19. Un eje
  // que no bajaba de 0 no se estira (ver `reservarPill`) y ahí el Mín sigue
  // subiendo, que en el suelo no choca con nada.
  //
  // Pegada a un borde la pill sale inclinada y a 40 px del punto (ver
  // `calloutPico`), y pide casi el doble de alto: en SO₂, con el Máx de 0 ppm
  // en la primera posición, subía hasta el rótulo del TWA de la jornada.
  const finitos = (vs: Array<number | null>) =>
    vs.filter((v): v is number => v !== null && Number.isFinite(v));
  const altosVisibles = finitos(datosVisibles.map(({ p }) => p.max));
  const bajosVisibles = finitos(datosVisibles.map(({ p }) => p.min));
  /** Alto que pide la pill del primer punto con ese valor, según dónde caiga. */
  const altoPillEn = (v: number, abajo: boolean) => {
    const pos = datosVisibles.find(({ p }) => (abajo ? p.min : p.max) === v);
    const fx = pos ? (pos.i - i0) / Math.max(1, largoVisible - 1) : 0.5;
    return fx < 0.15 || fx > 0.85 ? ALTO_PILL_PICO_DIAGONAL : ALTO_PILL_PICO;
  };
  const { yMin, yMax, intervalo } = (() => {
    const eje = rangoEje(valoresEje, u, escala);
    let r = { min: eje.yMin, max: eje.yMax };
    const d = critico && desviacion(critico.valor, u);
    const visible = critico && critico.coord[0] >= i0 && critico.coord[0] <= i1;
    if (d && visible) r = reservarPill(r.min, r.max, critico.valor, d.bajo);
    if (altosVisibles.length) {
      const alto = Math.max(...altosVisibles);
      const bajo = Math.min(...bajosVisibles);
      // Solo si el extremo cae dentro del eje: «Variación» lo deja fuera a
      // propósito y lo anuncia en el borde. Se repite con el eje ya
      // redondeado hasta que no cambie: estirar un lado, o cerrar el eje en
      // múltiplos del paso, encoge la fracción que le tocaba al otro (el Mín
      // de SO₂ volvía a subirse encima de la curva).
      const reservar = (v: number, abajo: boolean) => {
        if (desviacion(v, u) !== null || v < r.min || v > r.max) return;
        r = reservarPill(r.min, r.max, v, abajo, altoPillEn(v, abajo));
      };
      if (alto !== bajo)
        for (let k = 0; k < 4; k++) {
          const antes = r;
          reservar(alto, false);
          reservar(bajo, true);
          if (r.min === antes.min && r.max === antes.max) break;
          const a = ajustarEje(r.min, r.max);
          r = { min: a.yMin, max: a.yMax };
        }
    }
    if (r.min === eje.yMin && r.max === eje.yMax) return eje;
    return ajustarEje(r.min, r.max);
  })();
  const enEje = (v: number) => v >= yMin && v <= yMax;
  const dentro = (v: number) => desviacion(v, u) === null;

  // ── Datos de las series ──
  const datosProm = posiciones.map((p) => (p.tipo === "dato" ? p.prom : null));
  const datosMin = posiciones.map((p) => (p.tipo === "dato" ? p.min : null));
  const datosRango = posiciones.map((p) =>
    p.tipo === "dato" && p.min !== null && p.max !== null
      ? p.max - p.min
      : null,
  );
  // Línea gris punteada que cruza cada hueco: une el último dato antes con el
  // primero después, pasando por el medio de la franja. La curva medida sigue
  // cortada; esto va en su propia serie, fuera de la leyenda y del tooltip,
  // igual que en el gráfico de exposición.
  const datosPuente: Array<number | null> = posiciones.map(() => null);
  posiciones.forEach((p, i) => {
    if (p.tipo !== "hueco") return;
    const antes = posiciones[i - 1];
    const despues = posiciones[i + 1];
    if (antes?.tipo !== "dato" || despues?.tipo !== "dato") return;
    if (antes.prom === null || despues.prom === null) return;
    datosPuente[i - 1] = antes.prom;
    datosPuente[i] = (antes.prom + despues.prom) / 2;
    datosPuente[i + 1] = despues.prom;
  });
  const hayPuente = datosPuente.some((v) => v !== null);
  const mostrarPuntos = datosVisibles.length <= MAX_PUNTOS_CON_SIMBOLO;

  // ── Áreas: huecos, zonas fuera de límite, exposición (sin rótulos en el
  //    lienzo salvo las ventanas STEL/TWA) ──
  const sinRotulo = { label: { show: false } };
  // La franja gris de un hueco es una sola posición del eje, estrecha, y sin
  // rótulo se leía como un error del dato. Lleva en vertical qué fue y cuánto
  // duró, como en los gráficos de exposición.
  const areas: MarkAreaData = posiciones.flatMap((p, i) =>
    p.tipo === "hueco"
      ? [
          [
            {
              xAxis: i - 0.5,
              itemStyle: { color: colores.hueco },
              label: {
                show: true,
                formatter: `${p.apagado ? "Apagado" : "Sin señal"} · ${fmtMinutos(p.minutos)}`,
                // Al centro: dentro del hueco no pasa la curva, y arriba o
                // abajo chocaba con las pills de Máx/Mín del borde.
                position: "inside",
                rotate: 90,
                color: colores.ink,
                opacity: 0.8,
                fontSize: 10,
                fontWeight: 600,
              },
            },
            { xAxis: i + 0.5 },
          ] as MarkAreaData[number],
        ]
      : [],
  );
  if (u.limiteSuperior !== null && u.limiteSuperior < yMax)
    areas.push([
      {
        yAxis: u.limiteSuperior,
        itemStyle: { color: colores.fueraLimite },
        ...sinRotulo,
      },
      { yAxis: yMax },
    ] as MarkAreaData[number]);
  if (u.limiteInferior !== null && u.limiteInferior > yMin)
    areas.push([
      { yAxis: yMin, itemStyle: { color: colores.fueraLimite }, ...sinRotulo },
      { yAxis: u.limiteInferior },
    ] as MarkAreaData[number]);
  areas.push(...areasExposicion(serie, claves, unidad, colores));

  // ── Líneas: límites y cambio de día (tenue, la fecha va en el eje) ──
  const lineas: MarkLineData = lineasLimite(u, unidad, yMin, yMax, colores);

  for (let i = 1; i < n; i++)
    if (esInicioDia(posiciones, i))
      lineas.push({
        xAxis: i,
        lineStyle: {
          color: colores.eje,
          type: "solid",
          width: 1,
          opacity: 0.35,
        },
        label: { show: false },
      });

  // ── Callouts: máximo y mínimo del rango visible ──
  const ctx: ContextoMarcador = {
    theme,
    ink: colores.ink,
    yMin,
    yMax,
    largo: largoVisible,
    inicio: i0,
    umbral: u,
    unidad,
  };
  let iMax = -1;
  let vMax = Number.NEGATIVE_INFINITY;
  let iMin = -1;
  let vMin = Number.POSITIVE_INFINITY;
  for (const { i, p } of datosVisibles) {
    const hi = p.max;
    const lo = p.min;
    if (hi !== null && hi > vMax) {
      vMax = hi;
      iMax = i;
    }
    if (lo !== null && lo < vMin) {
      vMin = lo;
      iMin = i;
    }
  }
  // Anticolisión: si ambos pines caen casi en la misma vertical y no están en
  // un borde, cada etiqueta se extiende hacia un lado distinto.
  let alignMax: Alineado | undefined;
  let alignMin: Alineado | undefined;
  if (
    iMax >= 0 &&
    iMin >= 0 &&
    Math.abs(iMax - iMin) < Math.max(1, largoVisible * 0.08)
  ) {
    const fx = (iMax - i0) / Math.max(1, largoVisible - 1);
    if (fx > 0.15 && fx < 0.85) {
      alignMax = iMax <= iMin ? "right" : "left";
      alignMin = iMax <= iMin ? "left" : "right";
    }
  }
  // Dónde va a caer la pill roja. El máximo y el mínimo del periodo suelen ser
  // justo la posición que se salió de límite —la hora con la alarma es a la
  // vez la más baja del día—, y entonces las dos pills se dibujaban una encima
  // de la otra sobre el mismo punto.
  const iPeligro = critico?.coord[0] ?? -1;
  const juntos = (a: number, b: number) =>
    a >= 0 && b >= 0 && Math.abs(a - b) < Math.max(1, largoVisible * 0.08);
  let alignPeligro: Alineado | undefined;
  // Mismo punto: PELIGRO lo dice todo y con más urgencia, así que el pin
  // informativo sobra. Cerca pero no encima: cada uno se abre hacia un lado,
  // pero solo si cuelgan del mismo lado de la curva (Máx encima; Mín y un
  // cruce por abajo, debajo): si no, no se tocan y apartarlos solo empujaba
  // la pill fuera del recuadro. Tampoco se aparta hacia un borde cercano.
  const peligroAbajo =
    critico !== null && (desviacion(critico.valor, u)?.bajo ?? false);
  const fxDe = (i: number) => (i - i0) / Math.max(1, largoVisible - 1);
  const apartar = (iExtremo: number, abajo: boolean): Alineado | undefined => {
    if (iExtremo < 0 || iExtremo === iPeligro || !juntos(iExtremo, iPeligro))
      return undefined;
    if (abajo !== peligroAbajo) return undefined;
    const antes = iExtremo <= iPeligro;
    // "right" = la pill se abre hacia la izquierda del punto.
    if (antes ? fxDe(iExtremo) < 0.15 : fxDe(iExtremo) > 0.85) return undefined;
    alignPeligro = antes ? "left" : "right";
    return antes ? "right" : "left";
  };
  const alignMaxPeligro = apartar(iMax, false);
  const alignMinPeligro = apartar(iMin, true);

  const pico = serie.exposicion.pico;
  const minimo = serie.exposicion.minimo;
  const callouts: MarkPointItem[] = [];
  // Tramo plano (p. ej. todo en 0 al hacer zoom): cualquier punto sería "el
  // máx." y "el mín.", así que no se marca ninguno... salvo que ahí esté el
  // mínimo del periodo (al que lleva la flecha ◀): entonces sí sale su pin,
  // en su punto exacto, para confirmar que se llegó.
  const plano = vMax === vMin;
  const fueraVista =
    ventana && iMax >= 0
      ? extremosFueraDeVentana(posiciones, i0, i1, vMax, vMin)
      : null;
  const minDelPeriodoAqui = plano && (fueraVista?.minDentro ?? false);
  if (iMax >= 0 && !plano && iMax !== iPeligro && dentro(vMax) && enEje(vMax))
    callouts.push(
      ...calloutPico(ctx, [iMax, vMax], vMax, {
        titulo: "Máx",
        hora: pico && pico.valor === vMax ? pico.hora : posiciones[iMax].clave,
        align: alignMaxPeligro ?? alignMax,
      }),
    );
  if (
    iMin >= 0 &&
    (minDelPeriodoAqui || (!plano && iMin !== iMax)) &&
    iMin !== iPeligro &&
    dentro(vMin) &&
    enEje(vMin)
  )
    callouts.push(
      ...calloutPico(ctx, [iMin, vMin], vMin, {
        titulo: "Mín",
        hora:
          minimo && minimo.valor === vMin
            ? minimo.hora
            : posiciones[iMin].clave,
        align: alignMinPeligro ?? alignMin,
      }),
    );

  // Con zoom, el máx./mín. del periodo que quedó fuera de la vista se señala
  // con una flecha que apunta hacia él, a la altura de su valor (dentro del
  // recuadro) y algo metida desde el borde para que se lea como direccional.
  if (fueraVista) {
    const alto = yMax - yMin;
    // El eje X es de categorías: la flecha va en una posición entera.
    // Con pocas posiciones a la vista una sola ya es un salto grande: ahí la
    // flecha va en el borde mismo.
    const metido = largoVisible >= 30 ? Math.round(largoVisible * 0.03) : 0;
    const flecha = (e: ExtremoFuera, titulo: "Máx" | "Mín") =>
      flechaExtremo(
        ctx,
        [
          e.haciaDerecha ? i1 - metido : i0 + metido,
          Math.min(yMax - alto * 0.12, Math.max(yMin + alto * 0.08, e.v)),
        ],
        e.v,
        {
          titulo,
          hora:
            titulo === "Máx" && pico && pico.valor === e.v
              ? pico.hora
              : titulo === "Mín" && minimo && minimo.valor === e.v
                ? minimo.hora
                : posiciones[e.i].clave,
          haciaDerecha: e.haciaDerecha,
          irA: e.i,
        },
      );
    if (fueraVista.max) callouts.push(flecha(fueraVista.max, "Máx"));
    if (fueraVista.min) callouts.push(flecha(fueraVista.min, "Mín"));
  }

  // Variación recorta a propósito el grueso del dato, así que el máximo o el
  // mínimo del periodo pueden caer fuera del eje y su pin no se dibuja. Se
  // anuncian en el borde izquierdo (los límites usan el derecho) para que la
  // línea cortada no se lea como si ahí estuviera el extremo real.
  // La línea va punteada y tenue como la de los límites: con `opacity: 0`
  // ECharts no pinta tampoco su rótulo.
  const anunciarExtremo = (valor: number, arribaDelEje: boolean) => {
    const color = arribaDelEje ? COLOR_PICO : COLOR_MINIMO;
    lineas.push({
      name: `${arribaDelEje ? "Máx" : "Mín"} ${fmtValor(valor)} ${unidad} ${
        arribaDelEje ? "↑" : "↓"
      }`,
      yAxis: arribaDelEje ? yMax : yMin,
      lineStyle: { color, type: "dotted", width: 1, opacity: 0.5 },
      label: {
        show: true,
        formatter: "{b}",
        position: arribaDelEje ? "insideStartBottom" : "insideStartTop",
        color,
        fontSize: 10,
        fontWeight: "bold",
      },
    });
  };
  if (iMax >= 0 && !enEje(vMax)) anunciarExtremo(vMax, true);
  if (iMin >= 0 && iMin !== iMax && !enEje(vMin)) anunciarExtremo(vMin, false);

  // La pill aclara que el punto es una lectura de dentro de la hora solo si
  // de verdad difiere de lo que dibuja la curva.
  const posCritica = critico ? posiciones[critico.coord[0]] : undefined;
  const deLaHora =
    posCritica?.tipo === "dato" &&
    posCritica.lecturas > 1 &&
    posCritica.prom !== critico?.valor;
  const alertas = serieAlertas(ctx, puntosPeligro, alignPeligro, deLaHora);

  // ── Series ──
  // Rectas, sin smooth: entre dos horas no se sabe qué pasó, y suavizar
  // inventaba una campana de 10:00 a 12:00 alrededor de un pico de un minuto.
  const nombrePrincipal = "Promedio";
  const series: NonNullable<EChartOption["series"]> = [];
  series.push(
    {
      name: "_base",
      type: "line",
      data: datosMin,
      stack: "rango",
      connectNulls: false,
      showSymbol: false,
      silent: true,
      lineStyle: { opacity: 0 },
      z: 1,
    },
    {
      name: "Mín–máx",
      type: "line",
      data: datosRango,
      stack: "rango",
      connectNulls: false,
      showSymbol: false,
      silent: true,
      lineStyle: { opacity: 0 },
      areaStyle: { color: colores.rango },
      itemStyle: { color: colores.rangoLeyenda },
      z: 1,
    },
  );
  // Cada marca se llama como la curva a la que pertenece, porque la leyenda
  // oculta todo lo que lleva ese nombre: el puente del hueco va con el
  // promedio; los puntos rojos y las pills de Máx/Mín son lecturas de dentro
  // de la hora, así que van con la banda. Con otro nombre seguían en pantalla
  // al apagar su curva.
  if (hayPuente)
    series.push({
      name: nombrePrincipal,
      type: "line",
      data: datosPuente,
      connectNulls: false,
      showSymbol: false,
      silent: true,
      tooltip: { show: false },
      lineStyle: { color: colores.eje, width: 1.2, type: "dashed" },
      itemStyle: { color: colores.eje },
      z: 1,
    });
  series.push({
    name: nombrePrincipal,
    type: "line",
    data: datosProm,
    connectNulls: false,
    showSymbol: mostrarPuntos,
    symbolSize: 5,
    lineStyle: { width: 2, color: colores.promedio },
    itemStyle: { color: colores.promedio },
    z: 2,
  });
  // Límites, huecos y ventanas son del gráfico, no de una curva: van en una
  // serie sin datos fuera de la leyenda y no se apagan con nada.
  if (areas.length || lineas.length)
    series.push({
      name: "_marcas",
      type: "line",
      data: [],
      silent: true,
      tooltip: { show: false },
      z: 2,
      markArea: areas.length ? { silent: true, data: areas } : undefined,
      markLine: lineas.length
        ? { silent: true, symbol: "none", data: lineas }
        : undefined,
    });
  if (callouts.length)
    series.push({
      name: "Mín–máx",
      type: "line",
      data: [],
      z: 2,
      markPoint: { data: callouts, tooltip: tooltipMarcadores },
    });
  if (alertas) series.push({ ...alertas, name: "Mín–máx" });

  // ── Eje X ──
  const paso = Math.max(1, Math.ceil(datosVisibles.length / 10));
  const zoom = ventana
    ? { startValue: i0, endValue: i1 }
    : { start: 0, end: 100 };
  // Puente y alertas no llegan: van sin tooltip de eje.
  const auxiliares = new Set(["_base", "Mín–máx"]);

  return {
    animation: false,
    grid: { left: 52, right: 28, top: 40, bottom: 60 },
    legend: {
      data: [nombrePrincipal, "Mín–máx"],
      top: 4,
      textStyle: { color: colores.ink, fontSize: 12 },
      icon: "circle",
      itemWidth: 8,
      itemHeight: 8,
    },
    tooltip: {
      trigger: "axis",
      backgroundColor: colores.fondoTooltip,
      borderColor: colores.grid,
      textStyle: { color: colores.ink, fontSize: 12 },
      axisPointer: {
        type: "cross",
        label: {
          backgroundColor: colores.eje,
          formatter: (p: { axisDimension: string; value: unknown }) => {
            if (p.axisDimension !== "x") return fmtValor(Number(p.value));
            const pos = posiciones[claves.indexOf(String(p.value))];
            if (!pos || pos.tipo === "hueco") return "sin medición";
            return fmtHora(pos.clave);
          },
        },
      },
      formatter: (params: unknown) => {
        const lista = (Array.isArray(params) ? params : [params]) as Array<{
          seriesName?: string;
          dataIndex?: number;
        }>;
        const primero =
          lista.find(
            (x) =>
              typeof x.dataIndex === "number" &&
              !auxiliares.has(x.seriesName ?? ""),
          ) ?? lista.find((x) => typeof x.dataIndex === "number");
        const pos = primero ? posiciones[primero.dataIndex!] : undefined;
        if (!pos) return "";
        if (pos.tipo === "hueco")
          return `<b>Sin medición</b><br/>${fmtMinutos(pos.minutos)} sin lecturas`;
        const punto = (color: string, nombre: string, texto: string) =>
          `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${color};margin-right:6px"></span>${nombre}: <b>${texto}</b>`;
        const filas = [
          `<b>${fmtHora(pos.clave)}</b> · ${pos.intervalos}/${serie.puntosPorHora} intervalos · ${pos.lecturas} lect.`,
          punto(
            colores.promedio,
            "Promedio",
            `${fmtValor(pos.prom)} ${unidad}`,
          ),
          punto(
            colores.rangoLeyenda,
            "Mín – máx",
            `${fmtValor(pos.min)} – ${fmtValor(pos.max)} ${unidad}`,
          ),
        ];
        if (pos.cambio !== null)
          filas.push(`Δ vs. hora previa: <b>${fmtCambio(pos.cambio)}</b>`);
        if (pos.fueraLimite)
          filas.push(
            '<span style="color:#dc2626;font-weight:bold">⚠ Fuera de límite</span>',
          );
        else if (pos.inflexion)
          filas.push('<span style="color:#b45309">Cambio brusco</span>');
        else filas.push('<span style="opacity:.7">Normal</span>');
        if (pos.justificacion)
          filas.push(
            `<span style="opacity:.8">Justificación: ${escaparHtml(pos.justificacion)}</span>`,
          );
        return filas.join("<br/>");
      },
    },
    xAxis: {
      type: "category",
      data: claves,
      boundaryGap: false,
      axisLine: { lineStyle: { color: colores.grid } },
      axisTick: { alignWithLabel: true },
      axisLabel: {
        color: colores.eje,
        fontSize: 11,
        hideOverlap: true,
        // Candidatas: huecos, inicios de día y una de cada `paso`; hideOverlap
        // descarta las que aun así se encimen.
        interval: (i: number) => {
          const p = posiciones[i];
          if (!p) return false;
          if (p.tipo === "hueco") return true;
          if (esInicioDia(posiciones, i)) return true;
          return (i - i0) % paso === 0;
        },
        // ECharts le pasa al formatter el índice relativo al zoom (no el
        // absoluto, como a interval), así que se ubica la posición por su clave.
        formatter: (v: string) => {
          const i = indicePorClave.get(v) ?? -1;
          const p = posiciones[i];
          if (!p) return "";
          if (p.tipo === "hueco") return "{g|⋯}";
          return esInicioDia(posiciones, i)
            ? `{d|${fmtDiaCorto(p.clave)}}`
            : `{h|${p.clave.slice(11, 16)}}`;
        },
        rich: {
          d: { color: colores.ink, fontSize: 11, fontWeight: "bold" },
          h: { color: colores.eje, fontSize: 11 },
          g: { color: colores.eje, fontSize: 13, fontWeight: "bold" },
        },
      },
      splitLine: { show: false },
    },
    yAxis: {
      type: "value",
      min: yMin,
      max: yMax,
      interval: intervalo,
      name: unidad,
      nameTextStyle: { color: colores.eje, fontSize: 11, align: "right" },
      axisLabel: { color: colores.eje, fontSize: 11 },
      splitLine: { lineStyle: { color: colores.grid, type: "dashed" } },
    },
    // Un solo zoom en X (rueda/arrastre + barra inferior). `filterMode: none`
    // porque el rango del eje Y ya se calcula sobre la ventana visible.
    dataZoom: [
      {
        type: "inside",
        xAxisIndex: 0,
        filterMode: "none",
        minValueSpan: 1,
        ...zoom,
      },
      {
        type: "slider",
        xAxisIndex: 0,
        filterMode: "none",
        minValueSpan: 1,
        height: 20,
        bottom: 8,
        borderColor: colores.grid,
        textStyle: { color: colores.eje, fontSize: 10 },
        ...zoom,
      },
    ],
    series,
  };
}
