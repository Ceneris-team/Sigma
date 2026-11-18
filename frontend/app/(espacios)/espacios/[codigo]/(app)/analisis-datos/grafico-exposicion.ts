import type { Hueco, Serie } from "@/modules/monitoreo/analisis-datos.api";
import type { EChartOption, RangoZoom } from "@/components/cerro-verde/EChart";
import { COLORES, type Tema } from "./grafico";
import {
  COLOR_PELIGRO,
  FONDO_GRAFICO,
  MAX_PUNTOS_PELIGRO,
  PULSO_PELIGRO,
  TINTE_TRAMO_PELIGRO,
  cabeceraPeligro,
  desviacion,
  reservarPill,
  tramosSeguidos,
} from "./marcadores";
import { aFecha, escaparHtml, fmtMinutos, fmtValor, gasLabel } from "./formato";
import type { EscalaEje } from "./ui";
import { rotulosLimites } from "./limites";
import { nombreSigla } from "./siglas";

/**
 * Gráficos de exposición: los tres trazos que responden "qué pasó y cómo va la
 * jornada", cada uno por separado y luego los tres juntos.
 *
 * A diferencia de `grafico.ts`, que dibuja la malla fija de 5 min sobre un eje
 * de categorías, aquí el eje X es de tiempo real. Es la diferencia entre ver
 * la alarma de O₂ como lo que fue —catorce segundos dentro de una ráfaga
 * muestreada cada 10 s— y verla estirada al mismo ancho que los tramos de
 * cinco minutos que la rodean. El precio es que los tramos sin lecturas quedan
 * vacíos, que es justamente lo que hay que mostrar.
 */

export type Trazo = "lectura" | "media15" | "acumulado";

/**
 * Cómo encuadra el eje una tarjeta. Son las tres escalas que ofrece la barra
 * de filtros más una cuarta que no se puede elegir desde ahí: la enciende el
 * interruptor de la tarjeta cuando el límite queda desproporcionado con lo
 * medido (ver `VECES_PARA_AMPLIAR`).
 *
 * "limitesPlanos" dibuja todas las rayas a su altura verdadera, sin banda ni
 * eje partido, aunque la curva quede pegada al suelo: es la vista de
 * contexto, la que responde "¿cuánto me falta para el techo?". La otra cara
 * del interruptor es la escala de los datos, que responde "¿y qué pasó?".
 */
export type ModoEscala = EscalaEje | "limitesPlanos";

/** Ancla de la tarjeta de cada trazo: las preguntas frecuentes llevan hasta ella. */
export function idGraficoTrazo(trazo: Trazo): string {
  return `grafico-${trazo}`;
}

/** Ancla de la tarjeta «Los tres juntos». */
export const ID_GRAFICO_COMBINADO = "grafico-combinado";

/**
 * Severidad de una línea de referencia, que decide con qué fuerza se pinta:
 * `evacuacion` en rojo, `accion` (el punto de ajuste y los límites de
 * exposición) en ámbar y `margen` —el aviso previo— apenas insinuada, para
 * que no compita con las dos que sí son normativas.
 */
export type TonoLimite = "evacuacion" | "accion" | "margen";

/**
 * Qué clase de límite es. No es lo mismo que el tono: el tono dice cómo se
 * pinta, la clase dice qué significa, y la pantalla necesita las dos para
 * poder explicar en palabras un límite que no cupo en el eje.
 */
export type ClaseLimite = "aviso" | "accion" | "evacuacion" | "stel" | "twa";

/** Una línea de referencia del gráfico. */
export interface Limite {
  valor: number;
  etiqueta: string;
  clase: ClaseLimite;
  tono: TonoLimite;
}

/** Qué es cada trazo para este gas, en palabras del ingeniero. */
export interface DefTrazo {
  trazo: Trazo;
  titulo: string;
  descripcion: string;
  /** Límite principal, el que resume el trazo (null si el gas no lo tiene). */
  limite: number | null;
  etiquetaLimite: string | null;
  /**
   * Todas las líneas de referencia del trazo. La lectura instantánea tiene
   * dos en O₂ —se puede estar fuera por abajo y por arriba— y el resumen de
   * arriba solo podía quedarse con una.
   */
  limites: Limite[];
  color: string;
}

const MS_MIN = 60_000;

/**
 * Hasta dónde puede estirarse el eje para enseñar un límite. Tres veces el
 * rango medido: con más, la curva se aplasta contra el suelo y deja de verse
 * lo que pasó —un día de H2S entre 0 y 1.4 ppm contra un límite de 10 sería
 * una raya recta— y entonces es más honesto decirlo con palabras.
 *
 * Con el eje en "Límites" no se aplica: ahí se pidió ver las rayas, y la
 * curva pegada al suelo es justo lo que hay que ver.
 */
const VECES_RANGO = 3;

/**
 * Cuántas veces tiene que pasar el límite al dato para que la tarjeta ofrezca
 * el interruptor. Con el límite a menos del triple, las dos vistas dibujan
 * casi lo mismo y el interruptor sería un botón que no hace nada; a partir de
 * ahí la curva empieza a no distinguirse del suelo —H₂S del 24/08: 1 ppm de
 * pico contra un techo de 10— y hacen falta las dos, porque cada una contesta
 * una pregunta distinta y ninguna de las dos es prescindible: una dice si se
 * está lejos del límite, la otra qué pasó en la jornada.
 */
const VECES_PARA_AMPLIAR = 3;

function extremos(datos: Array<[number, number]>): [number, number] | null {
  if (datos.length === 0) return null;
  let min = datos[0][1];
  let max = datos[0][1];
  for (const [, v] of datos) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return [min, max];
}

function cabeEnEscala(valor: number, [min, max]: [number, number]): boolean {
  const holgura = VECES_RANGO * Math.max(max - min, Math.abs(max) * 0.1, 1e-6);
  return valor >= min - holgura && valor <= max + holgura;
}

/**
 * Dónde acaba cada límite: dibujado sobre la curva, subido a la banda de
 * arriba, o solo dicho con palabras.
 */
interface RepartoLimites {
  /** Caben sobre el dato: raya dentro del recuadro principal. */
  dentro: Limite[];
  /** No caben, pero el eje "Límites" los pidió: van a la banda de arriba. */
  banda: Limite[];
  /** No caben y no se pidieron: la tarjeta los dice con palabras. */
  fuera: Limite[];
}

/**
 * Los límites que caben sobre estos datos y los que no.
 *
 * Con la escala "Límites" los que no caben ya no estiran el eje hasta
 * aplastar la curva —H₂S entre 0 y 1 ppm con la evacuación en 15 ppm salía
 * como una raya recta pegada al suelo—: suben a una banda propia encima del
 * gráfico, con su escala. Así se ven las dos cosas, la jornada y el techo,
 * sin que una borre a la otra.
 *
 * Con "limitesPlanos" —la cara de contexto del interruptor de la tarjeta— no
 * hay banda ni reparto: todas las rayas se dibujan a su altura verdadera y el
 * eje se estira hasta la más alta. Ahí la curva pegada al suelo no es un
 * defecto, es la respuesta.
 */
function repartirLimites(
  limites: Limite[],
  datos: Array<[number, number]>,
  escala?: ModoEscala,
): RepartoLimites {
  const rango = extremos(datos);
  if (!rango) return { dentro: [], banda: [], fuera: limites };
  if (escala === "limitesPlanos")
    return { dentro: limites, banda: [], fuera: [] };
  const reparto: RepartoLimites = { dentro: [], banda: [], fuera: [] };
  for (const l of limites) {
    if (cabeEnEscala(l.valor, rango)) reparto.dentro.push(l);
    else if (escala !== "limites") reparto.fuera.push(l);
    // La banda va encima del gráfico, así que solo recoge techos. Un límite
    // que quedara muy por debajo del dato se sigue dibujando estirando el
    // eje hacia abajo: bajar el suelo no aplasta la curva como la aplasta
    // subir el techo.
    else if (l.valor > rango[1]) reparto.banda.push(l);
    else reparto.dentro.push(l);
  }
  return reparto;
}

interface ReservaPill {
  valor: number;
  bajo: boolean;
  fraccion: number;
}

/**
 * Eje Y que abarca los datos y los límites dibujados, con un 5 % de aire.
 * Sin esto ECharts encuadra solo los datos y la línea del límite se queda
 * fuera del recuadro: el gráfico dice "sin límite" cuando sí lo hay.
 *
 * Con `reserva`, además deja sitio a la pill de PELIGRO en su lado natural
 * (ver `reservarPill`).
 */
function ejeY(
  datos: Array<[number, number]>,
  limites: Limite[],
  reserva?: ReservaPill,
): { min?: number; max?: number } {
  const rango = extremos(datos);
  // Sin líneas que encuadrar, ECharts elige mejor que nosotros: deja números
  // redondos en el eje en vez de un 0.4899999994.
  if (!rango || limites.length === 0) return {};
  const min = Math.min(rango[0], ...limites.map((l) => l.valor));
  const max = Math.max(rango[1], ...limites.map((l) => l.valor));
  const aire = (max - min) * 0.05;
  // Una concentración no baja de 0: sin dato negativo, el aire tampoco.
  let lo = rango[0] >= 0 ? Math.max(0, min - aire) : min - aire;
  let hi = max + aire;
  if (reserva)
    ({ min: lo, max: hi } = reservarPill(
      lo,
      hi,
      reserva.valor,
      reserva.bajo,
      reserva.fraccion,
    ));
  // Se redondea hacia fuera a medio orden de magnitud para no arrastrar los
  // decimales del aire al eje.
  const paso =
    Math.pow(10, Math.floor(Math.log10(Math.max(max - min, 1e-9)))) / 2;
  return {
    min: Number((Math.floor(lo / paso) * paso).toFixed(6)),
    max: Number((Math.ceil(hi / paso) * paso).toFixed(6)),
  };
}

// ── Banda de límites: el eje partido ──────────────────────────────────────

/**
 * Alto en px de la banda que lleva los límites fuera de escala, y el hueco
 * que la separa del gráfico. El hueco es el corte del eje: sin él las dos
 * cajas se leerían como un solo eje continuo, y entre 1 ppm y 10 ppm no hay
 * nada dibujado.
 */
const ALTO_BANDA = 66;
const HUECO_BANDA = 30;

/** Lo que crece la tarjeta cuando el gráfico lleva banda. */
export const ALTO_EXTRA_BANDA = ALTO_BANDA + HUECO_BANDA;

/** Margen superior de cada gráfico sin banda (con ella, es el de la banda). */
const TOP_TRAZO = 28;
const TOP_COMBINADO = 34;

/** Ancho reservado al eje Y en el gráfico de un solo trazo. */
const ANCHO_EJE_TRAZO = 52;

/**
 * Los ejes X que mueve el zoom. Sin banda solo hay uno: nombrar el segundo
 * sería apuntar a un eje que no existe.
 */
function ejesDelZoom(conBanda: boolean): number[] {
  return conBanda ? [0, 1] : [0];
}

/**
 * La cruz del cursor cruza las dos cajas cuando hay banda; con una sola no
 * hay nada que enlazar.
 */
function punteroEnlazado(conBanda: boolean) {
  return conBanda ? { axisPointer: { link: [{ xAxisIndex: "all" }] } } : {};
}

/**
 * Aire por encima y por debajo de las rayas de la banda, en fracción de lo
 * que ocupan entre ellas. Arriba va más porque cada raya lleva su etiqueta
 * encima y la de más arriba se salía del recuadro; con una sola raya no hay
 * ancho del que sacarlo y el suelo es una fracción de su propio valor, que
 * la deja centrada.
 */
const AIRE_BANDA_ARRIBA = 0.7;
const AIRE_BANDA_ABAJO = 0.5;

/** El tramo de eje que cubre la banda: solo sus propias rayas, con aire. */
function rangoBanda(limites: Limite[]): { min: number; max: number } {
  const valores = limites.map((l) => l.valor);
  const lo = Math.min(...valores);
  const hi = Math.max(...valores);
  const ancho = hi - lo;
  const aire = (fraccion: number, minimo: number) =>
    Math.max(ancho * fraccion, Math.abs(hi) * minimo, 1e-6);
  return {
    min: Number((lo - aire(AIRE_BANDA_ABAJO, 0.18)).toFixed(6)),
    max: Number((hi + aire(AIRE_BANDA_ARRIBA, 0.26)).toFixed(6)),
  };
}

/**
 * El recuadro de la banda. Va tintado y con borde: dos cajas separadas se
 * leen como dos escalas, que es lo que son; sin el contorno parecerían la
 * parte de arriba del mismo gráfico.
 */
function gridBanda(
  tema: Tema,
  { top, left, right }: { top: number; left: number; right: number },
) {
  const c = COLORES[tema];
  return {
    top,
    left,
    right,
    height: ALTO_BANDA,
    show: true,
    backgroundColor: c.hueco,
    borderColor: c.grid,
    borderWidth: 1,
  };
}

/**
 * El eje X de la banda: las mismas horas que abajo, pero mudo. Las etiquetas
 * van una sola vez, bajo el gráfico grande; repetidas aquí solo robarían
 * alto a una caja que ya es estrecha.
 */
function ejeXBanda(
  tema: Tema,
  x0: number | undefined,
  x1: number | undefined,
  gridIndex: number,
) {
  return {
    type: "time" as const,
    gridIndex,
    min: x0,
    max: x1,
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { show: false },
    splitLine: { show: false },
  };
}

/**
 * El eje Y de la banda, ajustado a las rayas que lleva. Va sin números: cada
 * raya escribe el suyo al borde derecho, y un "10" suelto al pie de la banda
 * se leía como una marca del eje de abajo, que es el que no llega ahí.
 */
function ejeYBanda(limites: Limite[], gridIndex: number) {
  return {
    type: "value" as const,
    gridIndex,
    ...rangoBanda(limites),
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { show: false },
    splitLine: { show: false },
  };
}

/**
 * El corte del eje: dos rayitas cruzando la vertical del eje, a caballo
 * sobre el borde inferior de la banda. Es la notación de toda la vida para
 * "aquí falta un tramo", y sin ella las dos cajas se leen como un eje
 * continuo. Va pegada a la banda y no en medio del hueco porque ahí abajo
 * está el nombre del eje del gráfico grande.
 */
function marcaCorte(tema: Tema, left: number, bordeBanda: number) {
  const trazo = (dy: number) => ({
    type: "line" as const,
    shape: { x1: 0, y1: 7 + dy, x2: 13, y2: dy },
    style: { stroke: COLORES[tema].eje, lineWidth: 1.2 },
  });
  return {
    type: "group" as const,
    left: left - 7,
    top: bordeBanda - 6,
    silent: true,
    children: [trazo(0), trazo(5)],
  };
}

/**
 * La serie sin datos que lleva las rayas de la banda. Se llama como las
 * marcas fijas del gráfico principal para quedar igual de fuera de la
 * leyenda y del tooltip.
 */
function serieBanda(
  tema: Tema,
  limites: Limite[],
  xAxisIndex: number,
  yAxisIndex: number,
  lado: "inicio" | "fin" = "fin",
) {
  return {
    type: "line" as const,
    name: MARCAS_FIJAS,
    xAxisIndex,
    yAxisIndex,
    data: [],
    silent: true,
    tooltip: { show: false },
    markLine: {
      silent: true,
      symbol: "none",
      data: limites.map((l) => marcaLimite(l, tema, { lado, fondo: true })),
    },
  };
}

export function definirTrazos(serie: Serie, tema: Tema): DefTrazo[] {
  const c = COLORES[tema];
  const u = serie.unidad;
  const { umbral, tipoAcumulado } = serie;
  // La jornada con la que se reparte la dosis: las horas del Excel importado,
  // de la primera a la última lectura. Se nombra en los rótulos porque un TWA sin su
  // jornada no se puede comparar con nada.
  const jornada = fmtMinutos(serie.jornadaHoras * 60);
  const porExposicion = tipoAcumulado === "twa";

  // El tono sale de la clase: el aviso previo se insinúa, la evacuación grita
  // y todo lo demás —punto de ajuste y límites de exposición— va en ámbar.
  const linea = (
    valor: number | null,
    etiqueta: string,
    clase: ClaseLimite = "accion",
  ): Limite[] =>
    valor === null
      ? []
      : [
          {
            valor,
            etiqueta: `${etiqueta} ${fmtValor(valor)} ${u}`,
            clase,
            tono:
              clase === "aviso"
                ? "margen"
                : clase === "evacuacion"
                  ? "evacuacion"
                  : "accion",
          },
        ];
  // Los tres niveles de SSOst0026 sobre la lectura cruda. En O₂ se puede estar
  // fuera por los dos lados —falta de oxígeno por abajo y atmósfera enriquecida
  // por arriba—, así que sus dos líneas se dibujan siempre y se rotulan
  // «Mínimo» y «Máximo»; los gases tóxicos solo tienen techo y ahí "Acción" basta.
  const dosCotas =
    umbral.limiteInferior !== null && umbral.limiteSuperior !== null;
  // Con los límites del equipo cada raya ya se llama como su columna del
  // export («Low Limit», «High Limit») y no hace falta decir mín./máx.
  const r = rotulosLimites(umbral);
  const conLado = dosCotas && r.minimo === r.maximo;
  const accMin = conLado ? `${r.minimo} mín.` : r.minimo;
  const accMax = conLado ? `${r.maximo} máx.` : r.maximo;
  const limitesInstantaneos = [
    ...linea(umbral.holgura, "Aviso", "aviso"),
    ...linea(umbral.limiteInferior, accMin),
    ...linea(umbral.limiteSuperior, accMax),
    ...linea(umbral.evacuacion, r.evacuacion, "evacuacion"),
  ];

  return [
    {
      trazo: "lectura",
      titulo: "Lectura instantánea",
      descripcion:
        "Cada punto es una lectura del detector tal como la grabó, sin promediar.",
      // En O₂ el setpoint que importa es el de abajo: el peligro es la
      // deficiencia, y el techo de 23.5 solo acota la atmósfera enriquecida.
      limite: dosCotas
        ? umbral.limiteInferior
        : (umbral.limiteSuperior ?? umbral.limiteInferior),
      etiquetaLimite: dosCotas
        ? r.minimo === r.maximo
          ? `${r.minimo} ${fmtValor(umbral.limiteInferior)}–${fmtValor(umbral.limiteSuperior)} ${u}`
          : `${r.minimo} ${fmtValor(umbral.limiteInferior)} · ${r.maximo} ${fmtValor(umbral.limiteSuperior)} ${u}`
        : umbral.limiteSuperior !== null
          ? `${r.maximo} ${fmtValor(umbral.limiteSuperior)} ${u}`
          : umbral.limiteInferior !== null
            ? `${r.minimo} ${fmtValor(umbral.limiteInferior)} ${u}`
            : null,
      limites: limitesInstantaneos,
      color: c.promedio,
    },
    {
      trazo: "media15",
      titulo: porExposicion
        ? `${nombreSigla("STEL")} · media móvil`
        : "Media móvil de 15 min",
      descripcion: porExposicion
        ? "Promedio de los últimos 15 minutos en cada instante. Es como la norma evalúa una exposición corta: un pico de segundos casi no lo mueve, pero un cuarto de hora sostenido sí."
        : `Promedio de los últimos 15 minutos. ${gasLabel(serie.gas)} se evalúa por valor instantáneo, así que esto no es un ${nombreSigla("STEL", { enFrase: true })}: solo deja ver la tendencia por debajo del ruido del sensor.`,
      limite: porExposicion ? umbral.stel : null,
      etiquetaLimite:
        porExposicion && umbral.stel !== null
          ? `STEL ${fmtValor(umbral.stel)} ${u}`
          : null,
      limites: porExposicion
        ? linea(umbral.stel, "STEL", "stel")
        : limitesInstantaneos,
      color: c.exposicion,
    },
    {
      trazo: "acumulado",
      titulo: porExposicion
        ? `${nombreSigla("TWA")} acumulado · jornada de ${jornada}`
        : tipoAcumulado === "minimo"
          ? "Peor valor de la jornada"
          : "Máximo de la jornada",
      descripcion: porExposicion
        ? `Dosis acumulada desde el inicio, repartida sobre ${serie.horasReparto > serie.jornadaHoras ? `8 h (la jornada de ${jornada} del Excel es más corta que la de la norma)` : `la jornada de ${jornada} del Excel`}. Es el número que se compara con el límite legal: sube según cuánto tiempo se estuvo expuesto, no según lo alto que fue el pico. El valor de la jornada es el último de la línea.`
        : `El ${tipoAcumulado === "minimo" ? "valor más bajo" : "valor más alto"} registrado hasta ese momento. En ${gasLabel(serie.gas)} no importa la media sino si en algún instante se cruzó el límite, y esta línea no lo olvida.`,
      limite: porExposicion
        ? umbral.twa
        : tipoAcumulado === "minimo"
          ? umbral.limiteInferior
          : umbral.limiteSuperior,
      etiquetaLimite: porExposicion
        ? umbral.twa !== null
          ? `TWA ${fmtValor(umbral.twa)} ${u}`
          : null
        : tipoAcumulado === "minimo"
          ? umbral.limiteInferior !== null
            ? `${accMin} ${fmtValor(umbral.limiteInferior)} ${u}`
            : null
          : umbral.limiteSuperior !== null
            ? `${accMax} ${fmtValor(umbral.limiteSuperior)} ${u}`
            : null,
      // Mismo rótulo que en la lectura y la media, aunque aquí vaya una raya.
      limites: porExposicion
        ? linea(umbral.twa, `TWA ${jornada}`, "twa")
        : tipoAcumulado === "minimo"
          ? linea(umbral.limiteInferior, accMin)
          : [
              ...linea(umbral.limiteSuperior, accMax),
              ...linea(umbral.evacuacion, r.evacuacion, "evacuacion"),
            ],
      color: tipoAcumulado === "minimo" ? c.limite : "#7c3aed",
    },
  ];
}

function datos(serie: Serie, trazo: Trazo): Array<[number, number]> {
  const fuente =
    trazo === "lectura"
      ? serie.puntos
      : trazo === "media15"
        ? serie.media15
        : serie.acumulado;
  return fuente.map(([t, v]) => [aFecha(t).getTime(), v]);
}

/** `HH:MM:SS` del instante, en el reloj del detector. */
export function hhmmss(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/**
 * Corta la curva en cada hueco con un punto nulo a mitad del silencio. Sin
 * esto ECharts une la última lectura antes del hueco con la primera después,
 * y 30 min sin dato se leen como 30 min medidos en línea recta.
 */
function conCortes(
  puntos: Array<[number, number]>,
  serie: Serie,
): Array<[number, number | null]> {
  if (serie.huecos.length === 0) return puntos;
  const cortes = serie.huecos.map((h): [number, null] => [
    (aFecha(h.inicio).getTime() + aFecha(h.fin).getTime()) / 2,
    null,
  ]);
  return [...puntos, ...cortes].sort((a, b) => a[0] - b[0]);
}

/** Nombre de las series puente: los tooltips las ignoran. */
const PUENTE = "__puente_hueco";

/** Serie sin datos que lleva los límites y las franjas del gráfico combinado. */
const MARCAS_FIJAS = "__marcas_fijas";

/**
 * Línea gris punteada que une la última lectura antes de cada hueco con la
 * primera después. Da continuidad al gráfico sin hacer pasar el tramo por
 * medido: la curva sólida sigue cortada y esto va aparte, apagado para el
 * tooltip. Con leyenda se llama como su curva, así se oculta con ella.
 */
function puenteHueco(
  puntos: Array<[number, number]>,
  serie: Serie,
  tema: Tema,
  yAxisIndex = 0,
  nombre = PUENTE,
) {
  if (serie.huecos.length === 0 || puntos.length === 0) return [];
  const data: Array<[number, number | null]> = [];
  for (const h of serie.huecos) {
    const ini = aFecha(h.inicio).getTime();
    const fin = aFecha(h.fin).getTime();
    const antes = puntos.filter((p) => p[0] <= ini).at(-1);
    const despues = puntos.find((p) => p[0] >= fin);
    if (!antes || !despues) continue;
    if (data.length)
      data.push([(data[data.length - 1][0] + antes[0]) / 2, null]);
    data.push(antes, despues);
  }
  if (data.length === 0) return [];
  return [
    {
      type: "line" as const,
      name: nombre,
      yAxisIndex,
      data,
      silent: true,
      tooltip: { show: false },
      showSymbol: false,
      lineStyle: {
        color: COLORES[tema].eje,
        width: 1.2,
        type: "dashed" as const,
      },
      itemStyle: { color: COLORES[tema].eje },
      z: 1,
    },
  ];
}

/** Rótulo de la franja: si el equipo estaba apagado y cuánto duró. */
function rotuloHueco(h: Hueco): string {
  return `${h.apagado ? "Detector apagado" : "Sin grabar"} · ${fmtMinutos(Math.round(h.minutos))}`;
}

/** Sombreado gris de los huecos, rotulado con lo que duró cada uno. */
function areasHueco(serie: Serie, tema: Tema) {
  const c = COLORES[tema];
  return serie.huecos.map((h) => [
    {
      xAxis: aFecha(h.inicio).getTime(),
      itemStyle: { color: c.hueco },
      label: {
        show: true,
        // Desde el borde izquierdo de la franja hacia la derecha: centrado se
        // salía por la izquierda y la línea de la calibración, que va justo
        // antes del apagado, lo tachaba.
        position: "insideTopLeft" as const,
        color: c.eje,
        fontSize: 9,
        backgroundColor: FONDO_GRAFICO[tema],
        padding: [1, 3],
        formatter: rotuloHueco(h),
      },
    },
    { xAxis: aFecha(h.fin).getTime() },
  ]);
}

/** Intervalos reales de lectura rápida; no se ensanchan al bloque de 5 min. */
function areasRafaga(serie: Serie, tema: Tema) {
  return serie.rafagas
    .filter((r) => r.inicio < r.fin)
    .map((r) => [
      {
        xAxis: aFecha(r.inicio).getTime(),
        itemStyle: { color: COLORES[tema].rafaga },
        label: { show: false },
      },
      { xAxis: aFecha(r.fin).getTime() },
    ]);
}

/** El hueco que contiene el instante, para el tooltip sobre el corte. */
function huecoEn(serie: Serie, ms: number): Hueco | undefined {
  return serie.huecos.find(
    (h) => aFecha(h.inicio).getTime() < ms && ms < aFecha(h.fin).getTime(),
  );
}

function tooltipHueco(h: Hueco): string {
  const ini = hhmmss(aFecha(h.inicio).getTime());
  const fin = hhmmss(aFecha(h.fin).getTime());
  return [
    `<b>Sin medición · ${fmtMinutos(Math.round(h.minutos))}</b>`,
    `De ${ini} a ${fin}`,
    h.apagado
      ? "El detector estaba apagado."
      : "El detector estaba encendido pero no grabó lecturas.",
    "La línea punteada solo une los dos extremos: no es una medición.",
    `Este tramo no entra en el ${nombreSigla("STEL", { enFrase: true })} ni en el ${nombreSigla("TWA", { enFrase: true })}.`,
  ].join("<br/>");
}

/**
 * Eventos de rutina que no dicen nada del gas: 'Location' es el latido del
 * GPS, 'Check-in' el de conectividad. La calibración sí se marca —en gris y
 * con su nombre— precisamente porque no es exposición y el ingeniero tiene que
 * poder descartarla de un vistazo.
 */
const EVENTOS_RUTINA = /^(location|check-in|device status)$/i;

/**
 * Lo que sí es una alarma: el umbral al cruzarse y el pico del episodio. Se
 * dejan fuera los eventos "…ended", que marcan el final de lo mismo y
 * duplicarían el pin, y "Secondary mode peak reading", que es el pico que el
 * equipo guarda al cambiar de modo y no tiene nada que ver con una alarma.
 */
const EVENTOS_ALARMA = /^(high|low) threshold detected$|alarm|^peak reading$/i;

export interface EventoMarcado {
  t: number;
  texto: string;
  valor: number;
  esPrueba: boolean;
  esAlarma: boolean;
}

export function eventosMarcados(serie: Serie): EventoMarcado[] {
  const { limiteInferior: inf, limiteSuperior: sup } = serie.umbral;
  // El export ancho repite cada evento en las tres columnas de sensor, así que
  // la alarma de O₂ llega también en las filas de H2S y SO2. Solo es alarma
  // *de este gas* si la lectura de ese instante tocó su propio límite: el
  // detector disparó a 19.5 %vol de O₂ mientras el H2S marcaba 0.0 ppm.
  const enAlarma = (v: number) =>
    (inf !== null && v <= inf) || (sup !== null && v >= sup);

  return serie.eventos
    .filter((e) => !EVENTOS_RUTINA.test(e.evento))
    .map((e) => ({
      t: aFecha(e.t).getTime(),
      texto: e.evento,
      valor: e.valor,
      esPrueba: e.esPrueba,
      esAlarma:
        EVENTOS_ALARMA.test(e.evento) && !e.esPrueba && enAlarma(e.valor),
    }));
}

/** Margen para dar por hecho que una alarma y una lectura son el mismo instante. */
const MISMO_INSTANTE_MS = 30_000;

/** Si el trazo tiene algún punto rojo (para la leyenda). */
export function hayCruces(serie: Serie, trazo: Trazo): boolean {
  return datos(serie, trazo).some(([, v]) => cruzaLimiteTrazo(v, trazo, serie));
}

/**
 * Si el trazo tiene tantos cruces que no se marcan uno a uno: solo parpadea
 * el crítico y el resto va en tramos teñidos (ver `alertasExposicion`).
 */
export function crucesEnTramos(serie: Serie, trazo: Trazo): boolean {
  const c = cruces(datos(serie, trazo), serie, trazo);
  return !!c && c.peligrosos.length > MAX_PUNTOS_PELIGRO;
}

/** Instantes de las lecturas que tocaron o cruzaron el límite (puntos rojos). */
function instantesFuera(serie: Serie): number[] {
  return datos(serie, "lectura")
    .filter(([, v]) => cruzaLimiteTrazo(v, "lectura", serie))
    .map(([t]) => t);
}

/**
 * Alarmas del detector que no caen sobre ningún punto rojo.
 *
 * Una alarma de este gas solo cuenta si su lectura tocó el límite (ver
 * `eventosMarcados`), así que casi siempre coincide con una lectura fuera de
 * límite que ya lleva su punto rojo pulsante. Dibujar además el pin ponía una
 * segunda marca pegada a la primera y se leía como dos cruces. Esas alarmas
 * se cuentan en el tooltip del punto rojo; aquí quedan solo las que no tienen
 * punto propio.
 */
export function alarmasSueltas(serie: Serie): EventoMarcado[] {
  const fuera = instantesFuera(serie);
  return eventosMarcados(serie).filter(
    (e) =>
      e.esAlarma && !fuera.some((t) => Math.abs(t - e.t) <= MISMO_INSTANTE_MS),
  );
}

/** Marcas de alarma (rombo, como en la leyenda) sobre el trazo de lectura. */
function puntosEvento(serie: Serie, tema: Tema) {
  const c = COLORES[tema];
  return alarmasSueltas(serie).map((e) => ({
    xAxis: e.t,
    yAxis: e.valor,
    value: e.texto,
    itemStyle: { color: c.limite },
    label: { show: false },
  }));
}

/** Si el detector disparó una alarma en el instante de esta lectura. */
function alarmoAhi(serie: Serie, t: number): boolean {
  return eventosMarcados(serie).some(
    (e) => e.esAlarma && Math.abs(e.t - t) <= MISMO_INSTANTE_MS,
  );
}

/** Una prueba del equipo con gas patrón, tal como la anotó el export. */
export interface PruebaEquipo {
  t: number;
  valor: number;
  nombre: "bump test" | "calibración";
}

/**
 * Las pruebas con gas patrón que anotó el export: «Gas bump» es un bump test
 * —comprobar que los sensores responden—, no una calibración, que ajusta el
 * sensor. Las lecturas que siguen a la prueba también llegan con `esPrueba`
 * (es el gas patrón que queda en el sensor), pero no son otra prueba.
 */
export function pruebasEquipo(serie: Serie): PruebaEquipo[] {
  const pruebas: PruebaEquipo[] = [];
  for (const e of eventosMarcados(serie)) {
    if (!e.esPrueba || !/bump|calibra|cal check/i.test(e.texto)) continue;
    // Una por instante, aunque el export la repita.
    if (pruebas.some((p) => p.t === e.t)) continue;
    pruebas.push({
      t: e.t,
      valor: e.valor,
      nombre: /calibra|cal check/i.test(e.texto) ? "calibración" : "bump test",
    });
  }
  return pruebas;
}

/**
 * La prueba va como línea vertical, no como pin. Su lectura queda fuera de la
 * serie a propósito (es gas patrón), así que dibujarla a su altura la pondría
 * fuera del eje y ECharts la pegaría a un borde cualquiera: parecería un dato
 * que no es.
 */
function lineasPrueba(serie: Serie, tema: Tema) {
  const c = COLORES[tema];
  return pruebasEquipo(serie).map((p) => ({
    xAxis: p.t,
    lineStyle: { color: c.eje, type: "dotted" as const, width: 1 },
    label: {
      formatter: p.nombre,
      color: c.eje,
      fontSize: 9,
      // Con fondo: la línea de la rejilla lo cruzaba y el rótulo se leía
      // partido en dos.
      backgroundColor: FONDO_GRAFICO[tema],
      padding: [1, 2],
      // Abajo: arriba va el rótulo del hueco ("Detector apagado") y, con la
      // prueba justo antes de apagarlo, los dos se pisaban.
      position: "insideStartTop" as const,
    },
  }));
}

/**
 * Líneas de referencia de cada eje del gráfico combinado, sin repetir un mismo
 * valor. Cuando el acumulado comparte el eje izquierdo (O₂, LEL) su límite es
 * el mismo número que el de la lectura, y dibujarlo dos veces solo apila dos
 * etiquetas en el mismo píxel.
 *
 * `porValor` es lo que hace falta para dibujar; para explicar con palabras no
 * sirve, porque en H₂S la evacuación y el STEL valen los dos 15 ppm y quedarse
 * con uno borra un límite entero de la lista. Ahí se agrupa por clase.
 */
function limitesEje(
  serie: Serie,
  defs: DefTrazo[],
  eje: "izquierdo" | "derecho",
  porValor = true,
): Limite[] {
  const [dLectura, dMedia, dAcum] = defs;
  const ejePropio = serie.tipoAcumulado === "twa";
  const fuente =
    eje === "derecho"
      ? ejePropio
        ? dAcum.limites
        : []
      : [
          ...dLectura.limites,
          ...dMedia.limites,
          ...(ejePropio ? [] : dAcum.limites),
        ];
  const vistos = new Set<string>();
  return fuente.filter((l) => {
    const clave = porValor ? String(l.valor) : `${l.clase}|${l.valor}`;
    if (vistos.has(clave)) return false;
    vistos.add(clave);
    return true;
  });
}

/** Color y trazo de cada severidad, sobre la paleta del tema. */
export function estiloLimite(tono: TonoLimite, tema: Tema) {
  const c = COLORES[tema];
  if (tono === "evacuacion")
    return { color: c.limite, type: "dashed" as const, opacity: 1 };
  if (tono === "accion")
    return { color: c.exposicion, type: "dashed" as const, opacity: 1 };
  return { color: c.eje, type: "dotted" as const, opacity: 0.65 };
}

/**
 * Línea horizontal punteada con su etiqueta, al borde derecho del gráfico.
 *
 * En la banda, donde conviven las rayas de los dos ejes con escalas
 * distintas, las del eje izquierdo se rotulan a la izquierda: si no, la
 * «Acción 10 ppm» de la concentración y el «TWA 4.38 ppm» del acumulado caen
 * casi a la misma altura y se escriben una encima de la otra.
 */
function marcaLimite(
  l: Limite,
  tema: Tema,
  { lado = "fin", fondo = false }: { lado?: "inicio" | "fin"; fondo?: boolean } = {},
) {
  const { color, type, opacity } = estiloLimite(l.tono, tema);
  return {
    yAxis: l.valor,
    lineStyle: { color, type, width: 1, opacity },
    label: {
      formatter: l.etiqueta,
      color,
      fontSize: 10,
      opacity,
      distance: 3,
      // En la banda el rótulo va sobre fondo opaco: la caja es estrecha, las
      // rayas de los dos ejes caen a alturas parecidas y la de un límite
      // tachaba el nombre del otro.
      ...(fondo
        ? { backgroundColor: FONDO_GRAFICO[tema], padding: [1, 3] }
        : {}),
      position:
        lado === "inicio"
          ? ("insideStartTop" as const)
          : ("insideEndTop" as const),
    },
  };
}

/**
 * Los límites de este trazo que no caben en su eje. No se dibujan ni se
 * insinúan dentro del gráfico —cualquier raya ahí se lee como un umbral que la
 * curva podría estar cruzando—: la tarjeta los dice con palabras encima.
 */
export function fueraDeEscalaTrazo(
  serie: Serie,
  def: DefTrazo,
  escala?: ModoEscala,
): Limite[] {
  return repartirLimites(def.limites, datos(serie, def.trazo), escala).fuera;
}

/**
 * Los límites de este trazo que sí acabaron dibujados. La tarjeta los nombra
 * fuera del gráfico: dentro, cada raya lleva solo su número al borde derecho,
 * y viendo una alarma no hay forma de saber si la disparó la amarilla o la
 * roja, que es justo lo que hay que saber.
 */
export function dentroDeEscalaTrazo(
  serie: Serie,
  def: DefTrazo,
  escala?: ModoEscala,
): Limite[] {
  const { dentro, banda } = repartirLimites(
    def.limites,
    datos(serie, def.trazo),
    escala,
  );
  return [...dentro, ...banda];
}

/**
 * Los límites de este trazo que se dibujan en la banda de arriba y no sobre
 * la curva. La tarjeta lo dice: una raya que no está a la altura que le toca
 * hay que anunciarla, o se lee como si la curva pasara cerca.
 */
export function bandaDeTrazo(
  serie: Serie,
  def: DefTrazo,
  escala?: ModoEscala,
): Limite[] {
  return repartirLimites(def.limites, datos(serie, def.trazo), escala).banda;
}

/**
 * Lo más alto que llegó a marcar este trazo —lo más bajo en O₂, que es donde
 * el peligro está abajo—. Es contra esto y no contra la lectura instantánea
 * con lo que hay que comparar un límite que no cupo: el STEL y el acumulado
 * son promedios y nunca llegan tan arriba como un pico suelto.
 */
export function extremoTrazo(serie: Serie, def: DefTrazo): number | null {
  const valores = datos(serie, def.trazo).map(([, v]) => v);
  if (valores.length === 0) return null;
  return serie.tipoAcumulado === "minimo"
    ? Math.min(...valores)
    : Math.max(...valores);
}

/**
 * Cuántas veces pasa a lo medido el límite más alto de los que ni siquiera
 * caben estirando el eje. Cero si todos caben: entonces las dos caras del
 * interruptor dibujarían lo mismo y la tarjeta no lo ofrece.
 */
function desajuste(limites: Limite[], ds: Array<[number, number]>): number {
  const rango = extremos(ds);
  if (!rango) return 0;
  const pico = Math.max(Math.abs(rango[0]), Math.abs(rango[1]));
  // Una curva plana en cero no tiene detalle que ampliar.
  if (pico <= 0) return 0;
  const noCaben = limites.filter((l) => !cabeEnEscala(l.valor, rango));
  if (noCaben.length === 0) return 0;
  return Math.max(...noCaben.map((l) => Math.abs(l.valor))) / pico;
}

/** Lo desproporcionado que es el límite frente a este trazo. */
export function desajusteTrazo(serie: Serie, def: DefTrazo): number {
  return desajuste(def.limites, datos(serie, def.trazo));
}

/**
 * Lo mismo para «Los tres juntos», midiendo cada eje contra su propia curva:
 * el acumulado vale centésimas de lo que marca un pico, y compararlo con el
 * límite de la concentración daría un número que no describe nada.
 */
export function desajusteCombinado(serie: Serie, defs: DefTrazo[]): number {
  const ejePropio = serie.tipoAcumulado === "twa";
  const datosDer = datos(serie, "acumulado");
  const datosIzq = [
    ...datos(serie, "lectura"),
    ...datos(serie, "media15"),
    ...(ejePropio ? [] : datosDer),
  ];
  return Math.max(
    desajuste(limitesEje(serie, defs, "izquierdo"), datosIzq),
    desajuste(limitesEje(serie, defs, "derecho"), datosDer),
  );
}

/**
 * Si con este desajuste la tarjeta tiene que ofrecer las dos vistas. Va aquí
 * y no en la tarjeta para que el umbral viva junto a la cuenta que lo mide.
 */
export function pideInterruptor(desajuste: number): boolean {
  return desajuste > VECES_PARA_AMPLIAR;
}

// ── Alertas: anillo pulsante en cada punto fuera de límite ─────────────────

function cruzaLimiteTrazo(valor: number, trazo: Trazo, serie: Serie): boolean {
  const u = serie.umbral;
  if (trazo === "lectura") return desviacion(valor, u) !== null;
  if (trazo === "media15") {
    if (serie.tipoAcumulado === "twa" && u.stel !== null)
      return valor >= u.stel;
    return desviacion(valor, u) !== null;
  }
  if (serie.tipoAcumulado === "twa" && u.twa !== null) return valor >= u.twa;
  if (serie.tipoAcumulado === "minimo" && u.limiteInferior !== null)
    return valor <= u.limiteInferior;
  if (u.limiteSuperior !== null) return valor >= u.limiteSuperior;
  return false;
}

function magnitudCruce(valor: number, trazo: Trazo, serie: Serie): number {
  const u = serie.umbral;
  if (trazo === "lectura") return desviacion(valor, u)?.magnitud ?? 0;
  if (trazo === "media15") {
    if (serie.tipoAcumulado === "twa" && u.stel !== null)
      return Math.max(0, valor - u.stel);
    return desviacion(valor, u)?.magnitud ?? 0;
  }
  if (serie.tipoAcumulado === "twa" && u.twa !== null)
    return Math.max(0, valor - u.twa);
  if (serie.tipoAcumulado === "minimo" && u.limiteInferior !== null)
    return Math.max(0, u.limiteInferior - valor);
  if (u.limiteSuperior !== null) return Math.max(0, valor - u.limiteSuperior);
  return 0;
}

/**
 * Contra qué límite se lee el valor. `corto` es la versión para la pill, que
 * ya escribe el valor justo delante: "19.5 %vol · en el límite 19.5" repetía
 * el mismo número dos veces y parecía estar diciendo dos cosas.
 */
function textoContraLimite(
  valor: number,
  trazo: Trazo,
  serie: Serie,
  corto = false,
): string {
  const u = serie.umbral;
  const toca = (nombre: string, limite: number) =>
    corto ? `tocó el ${nombre}` : `en ${nombre} ${fmtValor(limite)}`;
  if (trazo === "media15" && serie.tipoAcumulado === "twa" && u.stel !== null) {
    return valor - u.stel <= 0
      ? toca("STEL", u.stel)
      : `sobre STEL ${fmtValor(u.stel)}`;
  }
  if (trazo === "acumulado") {
    if (serie.tipoAcumulado === "twa" && u.twa !== null) {
      return valor - u.twa <= 0
        ? toca("TWA", u.twa)
        : `sobre TWA ${fmtValor(u.twa)}`;
    }
    if (serie.tipoAcumulado === "minimo" && u.limiteInferior !== null) {
      return u.limiteInferior - valor <= 0
        ? toca("límite", u.limiteInferior)
        : `bajo el límite ${fmtValor(u.limiteInferior)}`;
    }
  }
  const d = desviacion(valor, u);
  if (!d) return "";
  return d.magnitud === 0
    ? toca("límite", d.limite)
    : `${fmtValor(d.magnitud)} ${d.bajo ? "bajo" : "sobre"} ${fmtValor(d.limite)}`;
}

/** Si el cruce es por debajo del límite (O₂ en deficiencia) o por encima. */
function cruzaPorAbajo(valor: number, trazo: Trazo, serie: Serie): boolean {
  if (trazo === "acumulado") return serie.tipoAcumulado === "minimo";
  if (trazo === "media15" && serie.tipoAcumulado === "twa") return false;
  return desviacion(valor, serie.umbral)?.bajo ?? false;
}

/** Fracción del eje Y que ocupa la pill con su separación. */
const ALTO_PILL = 0.22;

/**
 * Dónde cuelga la pill de PELIGRO: hacia fuera del cruce (debajo si cruzó por
 * abajo, encima si por arriba). El lado contrario es de donde viene la curva
 * y la pill la tapaba; si el preferido no cabe, se va al costado, a la altura
 * del dato. `ejeY` ya reserva ese sitio, así que el costado es la excepción.
 */
function ubicarPill(
  valor: number,
  bajo: boolean,
  fx: number,
  rangoY: { min?: number; max?: number },
  alto: number,
): { position: "top" | "bottom" | "left" | "right"; align?: string } {
  const preferido = bajo ? "bottom" : "top";
  const { min, max } = rangoY;
  const alinear = fx > 0.85 ? "right" : fx < 0.15 ? "left" : "center";
  if (min === undefined || max === undefined || max <= min)
    return { position: preferido, align: alinear };
  const f = (valor - min) / (max - min);
  const cabe = preferido === "top" ? f + alto <= 1 + 1e-6 : f - alto >= -1e-6;
  if (!cabe) return { position: fx > 0.5 ? "left" : "right" };
  return { position: preferido, align: alinear };
}

/**
 * Lecturas de un trazo que cruzan su límite y la más grave de ellas, que es
 * la que se lleva la pill. Lo usan tanto las alertas como el eje Y, que tiene
 * que reservarle sitio antes de dibujarse.
 */
function cruces(
  puntos: Array<[number, number]>,
  serie: Serie,
  trazo: Trazo,
): { peligrosos: Array<[number, number]>; critico: [number, number] } | null {
  let peligrosos = puntos.filter(([, v]) => cruzaLimiteTrazo(v, trazo, serie));
  if (peligrosos.length === 0) return null;
  if (trazo === "acumulado") peligrosos = filtrarAcumulados(peligrosos, serie);
  const critico = peligrosos.reduce((a, b) =>
    magnitudCruce(b[1], trazo, serie) > magnitudCruce(a[1], trazo, serie)
      ? b
      : a,
  );
  return { peligrosos, critico };
}

/** Lo que `ejeY` necesita para dejar sitio a la pill del punto crítico. */
function reservaAlerta(
  puntos: Array<[number, number]>,
  serie: Serie,
  trazo: Trazo,
): ReservaPill | undefined {
  const c = cruces(puntos, serie, trazo);
  if (!c) return undefined;
  return {
    valor: c.critico[1],
    bajo: cruzaPorAbajo(c.critico[1], trazo, serie),
    fraccion: ALTO_PILL,
  };
}

/**
 * En trazas acumuladas (peor valor / TWA) el valor solo empeora con el tiempo:
 * una vez que cruza el límite, todos los puntos restantes también lo cruzan y
 * marcarlos todos satura el gráfico de círculos rojos. Solo se conservan el
 * primer cruce y cada punto donde el valor empeoró respecto al anterior
 * marcado, que son los instantes con información nueva.
 */
function filtrarAcumulados(
  peligrosos: Array<[number, number]>,
  serie: Serie,
): Array<[number, number]> {
  if (peligrosos.length === 0) return peligrosos;
  const esMinimo = serie.tipoAcumulado === "minimo";
  const resultado: Array<[number, number]> = [peligrosos[0]];
  let ultimo = peligrosos[0][1];
  for (let i = 1; i < peligrosos.length; i++) {
    const v = peligrosos[i][1];
    if (esMinimo ? v < ultimo : v > ultimo) {
      resultado.push(peligrosos[i]);
      ultimo = v;
    }
  }
  return resultado;
}

/** Hasta dónde se estira el tinte de un tramo hacia la lectura vecina. */
const MARGEN_TRAMO_MS = 150_000;

/**
 * Tramos de lecturas seguidas que cruzan el límite, en tiempo: cada uno se
 * estira hasta medio camino de la lectura vecina (como mucho 2,5 min), para
 * que un cruce de una sola lectura también tenga ancho.
 */
function tramosPeligro(
  puntos: Array<[number, number]>,
  serie: Serie,
  trazo: Trazo,
): Array<[number, number]> {
  const indices = puntos.flatMap(([, v], i) =>
    cruzaLimiteTrazo(v, trazo, serie) ? [i] : [],
  );
  return tramosSeguidos(indices, (a, b) => b - a === 1).map(([a, b]) => {
    const t0 = puntos[a][0];
    const t1 = puntos[b][0];
    const antes = a > 0 ? (puntos[a - 1][0] + t0) / 2 : t0;
    const despues = b < puntos.length - 1 ? (t1 + puntos[b + 1][0]) / 2 : t1;
    return [
      Math.max(antes, t0 - MARGEN_TRAMO_MS),
      Math.min(despues, t1 + MARGEN_TRAMO_MS),
    ];
  });
}

/** Tramo del eje X a la vista, en ms. */
interface Vista {
  desde: number;
  hasta: number;
}

/**
 * Lo que el zoom deja a la vista de un eje que va de `x0` a `x1`. Las pills
 * eligen hacia qué lado abrirse con esto y no con la jornada entera: un punto
 * que en la jornada cae a la izquierda puede quedar pegado al borde derecho
 * del zoom, y la pill se salía del recuadro.
 */
function vistaConZoom(x0: number, x1: number, zoom?: RangoZoom): Vista {
  const largo = x1 - x0;
  return {
    desde: x0 + (largo * (zoom?.start ?? 0)) / 100,
    hasta: x0 + (largo * (zoom?.end ?? 100)) / 100,
  };
}

interface OpcionesAlertas {
  yAxisIndex?: number;
  /** Rango del eje Y ya dibujado, para saber si la pill cabe arriba o abajo. */
  rangoY?: { min?: number; max?: number };
  /** Lo que se ve con el zoom; sin él, la curva entera. */
  vista?: Vista;
}

function alertasExposicion(
  puntos: Array<[number, number]>,
  serie: Serie,
  trazo: Trazo,
  tema: Tema,
  { yAxisIndex = 0, rangoY = {}, vista }: OpcionesAlertas = {},
) {
  const c = cruces(puntos, serie, trazo);
  if (!c) return null;
  const { peligrosos, critico } = c;
  // Con muchos cruces, un anillo por lectura tapaba la curva: queda solo el
  // crítico parpadeando y el resto se tiñe por tramos (ver `serieAlertas`).
  const resumido = peligrosos.length > MAX_PUNTOS_PELIGRO;

  const fondo = FONDO_GRAFICO[tema];
  const contra = textoContraLimite(critico[1], trazo, serie, true);
  // Cada anillo rojo es una lectura que cruzó. Sin el número, dos anillos
  // juntos se leen como si el gráfico hubiera marcado dos veces lo mismo.
  const cabecera = cabeceraPeligro(peligrosos.length);
  const valorTxt = `{val|${fmtValor(critico[1])} ${serie.unidad} · ${contra}}`;
  const formatter = `${cabecera}\n${valorTxt}\n{hor|${hhmmss(critico[0])}}`;
  const t0 = vista?.desde ?? puntos[0][0];
  const t1 = vista?.hasta ?? puntos[puntos.length - 1][0];
  const fx = t1 > t0 ? (critico[0] - t0) / (t1 - t0) : 0.5;
  const { position, align } = ubicarPill(
    critico[1],
    cruzaPorAbajo(critico[1], trazo, serie),
    fx,
    rangoY,
    ALTO_PILL,
  );
  // La alarma del detector ya no lleva marca propia sobre el punto rojo (ver
  // `alarmasSueltas`): se dice aquí.
  const notaAlarma = (t: number) =>
    trazo === "lectura" && alarmoAhi(serie, t)
      ? "<br/>Aquí sonó la alarma del detector."
      : "";
  const detallePeligro = `<b style="color:${COLOR_PELIGRO}">⚠ PELIGRO</b><br/>${hhmmss(critico[0])}<br/><b>${fmtValor(critico[1])} ${escaparHtml(serie.unidad)}</b> · ${textoContraLimite(critico[1], trazo, serie)}${notaAlarma(critico[0])}`;

  return {
    name: "Alertas",
    type: "effectScatter" as const,
    animation: true,
    data: (resumido ? [critico] : peligrosos).map(([t, v]) => ({
      value: [t, v],
    })),
    symbolSize: resumido ? 12 : 10,
    itemStyle: { color: COLOR_PELIGRO, borderColor: fondo, borderWidth: 2 },
    rippleEffect: PULSO_PELIGRO,
    showEffectOn: "render" as const,
    z: 6,
    markArea: resumido
      ? {
          silent: true,
          data: tramosPeligro(puntos, serie, trazo).map(([t0, t1]) => [
            {
              xAxis: t0,
              itemStyle: { color: TINTE_TRAMO_PELIGRO },
              label: { show: false },
            },
            { xAxis: t1 },
          ]),
        }
      : undefined,
    yAxisIndex,
    tooltip: {
      trigger: "item" as const,
      formatter: (p: { value?: [number, number] }) => {
        // El markPoint de abajo cuelga de esta misma serie y llega sin `value`.
        if (!p.value) return detallePeligro;
        const [ms, v] = p.value;
        const c = textoContraLimite(v, trazo, serie);
        return `<b style="color:${COLOR_PELIGRO}">⚠ PELIGRO</b><br/>${hhmmss(ms)}<br/><b>${fmtValor(v)} ${escaparHtml(serie.unidad)}</b> · ${c}${notaAlarma(ms)}`;
      },
    },
    markPoint: {
      data: [
        {
          coord: critico,
          // El punto ya lo dibuja el `effectScatter` con su anillo pulsante:
          // un círculo más aquí duplicaba el marcador del punto crítico y
          // tapaba el pulso. Este símbolo es solo el ancla de la pill, y es
          // transparente por color y no por `opacity: 0`: la etiqueta hereda
          // la opacidad del símbolo, así que la pill salía invisible y solo se
          // veía su sombra roja difuminada, como un segundo punto.
          symbol: "circle" as const,
          symbolSize: 1,
          itemStyle: { color: "transparent", borderWidth: 0 },
          emphasis: { disabled: true },
          label: {
            show: true,
            position,
            align,
            distance: position === "left" || position === "right" ? 18 : 14,
            formatter,
            backgroundColor: COLOR_PELIGRO,
            borderRadius: 8,
            padding: [5, 9],
            lineHeight: 15,
            shadowBlur: 12,
            shadowColor: "rgba(239, 68, 68, 0.5)",
            rich: {
              ico: { color: "#fff", fontSize: 10, fontWeight: "bold" as const },
              tit: { color: "#fff", fontSize: 10, fontWeight: "bold" as const },
              cnt: { color: "rgba(255,255,255,0.85)", fontSize: 10 },
              hor: { color: "rgba(255,255,255,0.85)", fontSize: 10 },
              val: { color: "#fff", fontSize: 12, fontWeight: 600 as const },
            },
          },
        },
      ],
    },
  };
}

/**
 * Pin con el valor que resume cada trazo, para que no haya que ir a buscarlo
 * con el cursor: el máximo de la lectura y del STEL (y el mínimo de la
 * lectura si el gas tiene límite por abajo, como el O₂; ahí la media solo
 * lleva su mínimo), y el del acumulado: el TWA final, o el peor valor en el
 * instante en que se alcanzó. La pill va al costado del punto, a su
 * altura: el pico está por definición arriba del todo y encima no hay sitio.
 */
function pinesResumen(
  puntos: Array<[number, number]>,
  serie: Serie,
  trazo: Trazo,
  color: string,
  tema: Tema,
  vista?: Vista,
) {
  if (puntos.length === 0) return [];
  const c = COLORES[tema];
  const u = serie.unidad;
  const t0 = vista?.desde ?? puntos[0][0];
  const t1 = vista?.hasta ?? puntos[puntos.length - 1][0];
  const lado = (t: number) =>
    t1 > t0 && (t - t0) / (t1 - t0) > 0.6 ? "left" : "right";
  const pin = ([t, v]: [number, number], titulo: string) => ({
    coord: [t, v],
    symbol: "circle",
    symbolSize: 7,
    itemStyle: {
      color: FONDO_GRAFICO[tema],
      borderColor: color,
      borderWidth: 2,
    },
    emphasis: { disabled: true },
    label: {
      show: true,
      position: lado(t),
      distance: 8,
      formatter: `{t|${titulo}} {v|${fmtValor(v)} ${u}} {h|${hhmmss(t).slice(0, 5)}}`,
      backgroundColor: FONDO_GRAFICO[tema],
      borderColor: color,
      borderWidth: 1,
      borderRadius: 6,
      padding: [3, 6],
      rich: {
        t: { color, fontSize: 10, fontWeight: "bold" as const },
        v: { color: c.ink, fontSize: 11, fontWeight: 600 as const },
        h: { color: c.eje, fontSize: 10 },
      },
    },
  });
  if (trazo === "acumulado") {
    const ultimo = puntos[puntos.length - 1];
    if (serie.tipoAcumulado === "twa") return [pin(ultimo, "TWA jornada")];
    // El peor valor se alcanza una vez y la línea solo lo arrastra hasta el
    // final: la hora que importa es la de ese instante, no la del cierre.
    const alcanzado = puntos.find(([, v]) => v === ultimo[1]) ?? ultimo;
    return [
      pin(
        alcanzado,
        serie.tipoAcumulado === "minimo"
          ? "Mín. de la jornada"
          : "Máx. de la jornada",
      ),
    ];
  }
  let max = puntos[0];
  let min = puntos[0];
  for (const p of puntos) {
    if (p[1] > max[1]) max = p;
    if (p[1] < min[1]) min = p;
  }
  // Una curva plana no tiene pico que señalar.
  if (max[1] === min[1]) return [];
  // La media solo es un STEL en los gases tóxicos. En O₂ lo que cuenta es
  // cuánto bajó: su máximo es aire normal.
  if (trazo === "media15" && serie.tipoAcumulado === "minimo")
    return [pin(min, "Mín.")];
  const out = [
    pin(
      max,
      trazo === "media15" && serie.tipoAcumulado === "twa"
        ? "STEL máx."
        : "Máx.",
    ),
  ];
  if (trazo === "lectura" && serie.umbral.limiteInferior !== null)
    out.push(pin(min, "Mín."));
  return out;
}

interface OpcionesTrazo {
  serie: Serie;
  def: DefTrazo;
  tema: Tema;
  escala?: ModoEscala;
  /**
   * Zoom del usuario, en % del eje. Vuelve en el dataZoom para no perderlo al
   * redibujar, y con él las pills se abren hacia dentro de lo que se ve.
   */
  zoom?: RangoZoom;
}

/** Un solo trazo, para verlo aislado. */
/**
 * Los valores distintos que un trazo tiene en el instante del tooltip.
 *
 * El detector deja dos lecturas en el mismo segundo cuando salta una alarma —la
 * que la disparó y la del envío periódico— y las dos se conservan: la baja es
 * justo la que cruzó el límite. ECharts entonces manda un punto por cada una y
 * el tooltip escribía la misma curva dos veces. Cuando los dos números son el
 * mismo (la media móvil y el acumulado no cambian dentro del segundo) queda uno
 * solo; cuando difieren de verdad se enseñan los dos, porque esconder el menor
 * sería esconder la lectura que activó el detector.
 */
function valoresDelInstante(
  puntos: Array<{ value: [number, number] }>,
): string {
  const vistos: number[] = [];
  for (const p of puntos)
    if (!vistos.includes(p.value[1])) vistos.push(p.value[1]);
  return vistos.map((v) => fmtValor(v)).join(" y ");
}

export function opcionTrazo({
  serie,
  def,
  tema,
  escala,
  zoom,
}: OpcionesTrazo): EChartOption {
  const c = COLORES[tema];
  const u = serie.unidad;
  const eventos = eventosMarcados(serie);

  const puntos = datos(serie, def.trazo);
  // El eje va fijo de la primera a la última lectura, así el % del zoom se
  // traduce a las mismas horas que se ven.
  const [x0] = puntos[0] ?? [];
  const [x1] = puntos.at(-1) ?? [];
  const vista =
    x0 !== undefined && x1 !== undefined
      ? vistaConZoom(x0, x1, zoom)
      : undefined;
  const { dentro, banda } = repartirLimites(def.limites, puntos, escala);
  const lineasLimite = dentro.map((l) => marcaLimite(l, tema));
  const rangoY = ejeY(puntos, dentro, reservaAlerta(puntos, serie, def.trazo));
  // Con banda, el gráfico empieza más abajo para dejarle sitio arriba.
  const topPrincipal = TOP_TRAZO + (banda.length ? ALTO_EXTRA_BANDA : 0);
  const alertas = alertasExposicion(puntos, serie, def.trazo, tema, {
    rangoY,
    vista,
  });

  return {
    animation: false,
    grid: [
      { left: ANCHO_EJE_TRAZO, right: 16, top: topPrincipal, bottom: 58 },
      ...(banda.length
        ? [gridBanda(tema, { top: TOP_TRAZO, left: ANCHO_EJE_TRAZO, right: 16 })]
        : []),
    ],
    graphic: banda.length
      ? [marcaCorte(tema, ANCHO_EJE_TRAZO, TOP_TRAZO + ALTO_BANDA)]
      : [],
    dataZoom: [
      // Las dos cajas comparten las horas: el zoom tiene que mover las dos.
      {
        type: "inside",
        filterMode: "none",
        xAxisIndex: ejesDelZoom(banda.length > 0),
        ...zoom,
      },
      {
        type: "slider",
        height: 18,
        bottom: 8,
        filterMode: "none",
        xAxisIndex: ejesDelZoom(banda.length > 0),
        borderColor: c.grid,
        textStyle: { color: c.eje, fontSize: 9 },
        ...zoom,
      },
    ],
    tooltip: {
      trigger: "axis",
      // Sin el enlace la cruz se corta en el borde de la caja de abajo y las
      // dos parecen gráficos distintos.
      ...punteroEnlazado(banda.length > 0),
      backgroundColor: c.fondoTooltip,
      borderColor: c.grid,
      textStyle: { color: c.ink, fontSize: 12 },
      formatter: (params: unknown) => {
        const arr = (
          params as Array<{ seriesName: string; value: [number, number] }>
        ).filter((p) => p.seriesName !== PUENTE);
        if (!arr.length) return "";
        const ms = arr[0].value[0];
        const hueco = huecoEn(serie, ms);
        if (hueco && arr.every((p) => p.value[1] === null))
          return tooltipHueco(hueco);
        const ev = eventos.find((e) => Math.abs(e.t - ms) < 1000);
        return [
          `<b>${hhmmss(ms)}</b>`,
          `${escaparHtml(def.titulo)}: <b>${valoresDelInstante(arr)} ${escaparHtml(u)}</b>`,
          ev
            ? `<span style="color:${ev.esPrueba ? c.eje : c.limite}">${escaparHtml(ev.texto)}${ev.esPrueba ? " · no es exposición" : ""}</span>`
            : "",
        ]
          .filter(Boolean)
          .join("<br/>");
      },
    },
    xAxis: [
      {
        type: "time",
        min: x0,
        max: x1,
        axisLine: { lineStyle: { color: c.grid } },
        axisLabel: { color: c.eje, fontSize: 10, hideOverlap: true },
        splitLine: { show: false },
      },
      ...(banda.length ? [ejeXBanda(tema, x0, x1, 1)] : []),
    ],
    yAxis: [
      {
        type: "value",
        scale: true,
        ...rangoY,
        name: u,
        nameGap: banda.length ? 10 : 15,
        nameTextStyle: { color: c.eje, fontSize: 10 },
        axisLabel: { color: c.eje, fontSize: 10 },
        splitLine: { lineStyle: { color: c.grid } },
      },
      ...(banda.length ? [ejeYBanda(banda, 1)] : []),
    ],
    series: [
      ...(banda.length ? [serieBanda(tema, banda, 1, 1)] : []),
      {
        type: "line",
        name: def.titulo,
        data: conCortes(puntos, serie),
        showSymbol: false,
        symbolSize: 4,
        lineStyle: {
          color: def.color,
          width: def.trazo === "lectura" ? 1.2 : 2,
        },
        itemStyle: { color: def.color },
        // El área solo bajo la dosis, porque ahí sí significa algo: lo
        // acumulado. Bajo un mínimo corriente sería una mancha sin sentido.
        areaStyle:
          def.trazo === "acumulado" && serie.tipoAcumulado === "twa"
            ? { color: def.color, opacity: 0.12 }
            : undefined,
        markLine: {
          silent: true,
          symbol: "none",
          data: [...lineasLimite, ...lineasPrueba(serie, tema)],
        },
        markArea: {
          silent: true,
          data: [...areasRafaga(serie, tema), ...areasHueco(serie, tema)],
        },
        markPoint: {
          symbol: "diamond",
          symbolSize: 10,
          data: [
            ...(def.trazo === "lectura" ? puntosEvento(serie, tema) : []),
            // Con cruce, la pill de PELIGRO ya dice el valor.
            ...(alertas
              ? []
              : pinesResumen(puntos, serie, def.trazo, def.color, tema, vista)),
          ],
        },
      },
      ...puenteHueco(puntos, serie, tema),
      ...(alertas ? [alertas] : []),
    ],
  } as EChartOption;
}

/**
 * Los tres juntos.
 *
 * La dosis acumulada necesita su propio eje: en una jornada limpia vale
 * centésimas de lo que marca un pico y con un solo eje quedaría pegada al
 * suelo. El mínimo/máximo corriente de O₂ y LEL, en cambio, es la misma
 * magnitud que la lectura, así que comparte el eje izquierdo — con dos ejes
 * saldrían dos escalas idénticas, una al lado de la otra.
 */
export function opcionCombinada({
  serie,
  tema,
  defs,
  escala,
  zoom,
}: {
  serie: Serie;
  tema: Tema;
  defs: DefTrazo[];
  escala?: ModoEscala;
  /** Zoom del usuario, en % del eje (ver `OpcionesTrazo`). */
  zoom?: RangoZoom;
}): EChartOption {
  const c = COLORES[tema];
  const u = serie.unidad;
  const [dLectura, dMedia, dAcum] = defs;
  const eventos = eventosMarcados(serie);
  const ejePropio = serie.tipoAcumulado === "twa";

  const datosDer = datos(serie, "acumulado");
  const datosIzq = [
    ...datos(serie, "lectura"),
    ...datos(serie, "media15"),
    ...(ejePropio ? [] : datosDer),
  ];
  const { dentro: limIzq, banda: bandaIzq } = repartirLimites(
    limitesEje(serie, defs, "izquierdo"),
    datosIzq,
    escala,
  );
  const { dentro: limDer, banda: bandaDer } = repartirLimites(
    limitesEje(serie, defs, "derecho"),
    datosDer,
    escala,
  );
  const limitesIzq = limIzq.map((l) => marcaLimite(l, tema));
  // La banda es una sola caja con hasta dos escalas: la concentración a la
  // izquierda y el acumulado a la derecha, igual que el gráfico de abajo.
  const conBanda = bandaIzq.length > 0 || bandaDer.length > 0;
  const topPrincipal = TOP_COMBINADO + (conBanda ? ALTO_EXTRA_BANDA : 0);
  const izq = 58;
  const der = ejePropio ? 64 : 20;
  // Los ejes del gráfico principal van primero; los de la banda detrás, así
  // que su índice depende de si el acumulado tiene eje propio.
  const iBandaIzq = ejePropio ? 2 : 1;
  const iBandaDer = iBandaIzq + (bandaIzq.length ? 1 : 0);
  const rangoIzq = ejeY(
    datosIzq,
    limIzq,
    reservaAlerta(datos(serie, "lectura"), serie, "lectura"),
  );
  // El eje X va fijo de la primera a la última lectura. Con las curvas
  // ocultas en la leyenda se ajustaba a lo que quedaba y la jornada se
  // encogía a media hora; y así el % del zoom se traduce a las horas que se ven.
  const lectura = datos(serie, "lectura");
  const [x0] = lectura[0] ?? [];
  const [x1] = lectura.at(-1) ?? [];
  const vista =
    x0 !== undefined && x1 !== undefined
      ? vistaConZoom(x0, x1, zoom)
      : undefined;
  const alertasLectura = alertasExposicion(lectura, serie, "lectura", tema, {
    rangoY: rangoIzq,
    vista,
  });

  return {
    animation: false,
    grid: [
      { left: izq, right: der, top: topPrincipal, bottom: 58 },
      ...(conBanda
        ? [gridBanda(tema, { top: TOP_COMBINADO, left: izq, right: der })]
        : []),
    ],
    graphic: conBanda
      ? [marcaCorte(tema, izq, TOP_COMBINADO + ALTO_BANDA)]
      : [],
    legend: {
      top: 0,
      textStyle: { color: c.ink, fontSize: 11 },
      data: defs.map((d) => d.titulo),
    },
    tooltip: {
      trigger: "axis",
      ...punteroEnlazado(conBanda),
      backgroundColor: c.fondoTooltip,
      borderColor: c.grid,
      textStyle: { color: c.ink, fontSize: 12 },
      formatter: (params: unknown) => {
        // Los puentes de los huecos no llegan aquí: van sin tooltip.
        const arr = params as Array<{
          seriesName: string;
          value: [number, number];
          color: string;
        }>;
        if (!arr.length) return "";
        const ms = arr[0].value[0];
        const hueco = huecoEn(serie, ms);
        if (hueco && arr.every((p) => p.value[1] === null))
          return tooltipHueco(hueco);
        const ev = eventos.find((e) => Math.abs(e.t - ms) < 1000);
        // Una fila por trazo, no por punto: si el instante trae dos lecturas,
        // ECharts manda las tres curvas repetidas y el tooltip parecía tener
        // los datos duplicados.
        const porTrazo = new Map<
          string,
          { color: string; valores: number[] }
        >();
        for (const p of arr) {
          const g = porTrazo.get(p.seriesName);
          if (!g)
            porTrazo.set(p.seriesName, {
              color: p.color,
              valores: [p.value[1]],
            });
          else if (!g.valores.includes(p.value[1])) g.valores.push(p.value[1]);
        }
        const filas = [...porTrazo].map(
          ([nombre, g]) =>
            `<span style="color:${g.color}">●</span> ${escaparHtml(nombre)}: <b>${g.valores.map((v) => fmtValor(v)).join(" y ")} ${escaparHtml(u)}</b>`,
        );
        return [
          `<b>${hhmmss(ms)}</b>`,
          ...filas,
          ev
            ? `<span style="color:${ev.esPrueba ? c.eje : c.limite}">${escaparHtml(ev.texto)}${ev.esPrueba ? " · no es exposición" : ""}</span>`
            : "",
        ]
          .filter(Boolean)
          .join("<br/>");
      },
    },
    dataZoom: [
      // Las dos cajas comparten las horas: el zoom mueve las dos.
      {
        type: "inside",
        filterMode: "none",
        xAxisIndex: ejesDelZoom(conBanda),
        ...zoom,
      },
      {
        type: "slider",
        height: 18,
        bottom: 8,
        filterMode: "none",
        xAxisIndex: ejesDelZoom(conBanda),
        borderColor: c.grid,
        textStyle: { color: c.eje, fontSize: 9 },
        ...zoom,
      },
    ],
    xAxis: [
      {
        type: "time",
        min: x0,
        max: x1,
        axisLine: { lineStyle: { color: c.grid } },
        axisLabel: { color: c.eje, fontSize: 10, hideOverlap: true },
        splitLine: { show: false },
      },
      ...(conBanda ? [ejeXBanda(tema, x0, x1, 1)] : []),
    ],
    yAxis: [
      {
        type: "value",
        scale: true,
        ...rangoIzq,
        name: `Concentración (${u})`,
        nameGap: conBanda ? 10 : 15,
        nameTextStyle: { color: c.eje, fontSize: 10 },
        axisLabel: { color: c.eje, fontSize: 10 },
        splitLine: { lineStyle: { color: c.grid } },
      },
      ...(ejePropio
        ? [
            {
              type: "value" as const,
              scale: true,
              ...ejeY(datosDer, limDer),
              name: dAcum.titulo.split(" · ")[0],
              nameTextStyle: { color: dAcum.color, fontSize: 10 },
              axisLabel: { color: dAcum.color, fontSize: 10 },
              splitLine: { show: false },
            },
          ]
        : []),
      ...(bandaIzq.length ? [ejeYBanda(bandaIzq, 1)] : []),
      ...(bandaDer.length
        ? [{ ...ejeYBanda(bandaDer, 1), position: "right" as const }]
        : []),
    ],
    series: [
      ...(bandaIzq.length
        ? [
            serieBanda(
              tema,
              bandaIzq,
              1,
              iBandaIzq,
              bandaDer.length ? "inicio" : "fin",
            ),
          ]
        : []),
      ...(bandaDer.length ? [serieBanda(tema, bandaDer, 1, iBandaDer)] : []),
      // Lo que es del gráfico y no de una curva —límites, raya del bump test,
      // franjas sin medición— va en una serie aparte, fuera de la leyenda.
      // Colgaba de la lectura, y al ocultarla se iba el límite justo cuando
      // se quiere leer el peor valor contra él.
      {
        type: "line",
        name: MARCAS_FIJAS,
        data: [],
        silent: true,
        tooltip: { show: false },
        markArea: {
          silent: true,
          data: [...areasRafaga(serie, tema), ...areasHueco(serie, tema)],
        },
        markLine: {
          silent: true,
          symbol: "none",
          data: [...limitesIzq, ...lineasPrueba(serie, tema)],
        },
      },
      {
        type: "line",
        name: dLectura.titulo,
        data: conCortes(lectura, serie),
        showSymbol: false,
        lineStyle: { color: dLectura.color, width: 1.1, opacity: 0.75 },
        itemStyle: { color: dLectura.color },
        markPoint: {
          symbol: "diamond",
          symbolSize: 10,
          data: [
            ...puntosEvento(serie, tema),
            ...(alertasLectura
              ? []
              : pinesResumen(
                  lectura,
                  serie,
                  "lectura",
                  dLectura.color,
                  tema,
                  vista,
                )),
          ],
        },
      },
      {
        type: "line",
        name: dMedia.titulo,
        data: conCortes(datos(serie, "media15"), serie),
        showSymbol: false,
        lineStyle: { color: dMedia.color, width: 2 },
        itemStyle: { color: dMedia.color },
        markPoint: {
          data: pinesResumen(
            datos(serie, "media15"),
            serie,
            "media15",
            dMedia.color,
            tema,
            vista,
          ),
        },
      },
      {
        type: "line",
        name: dAcum.titulo,
        yAxisIndex: ejePropio ? 1 : 0,
        data: conCortes(datosDer, serie),
        showSymbol: false,
        lineStyle: { color: dAcum.color, width: 2 },
        itemStyle: { color: dAcum.color },
        // Sin relleno: aquí comparte lienzo con la concentración y el área
        // morada, medida en su propio eje, parecía una concentración alta.
        // Sin eje propio, el peor valor es la misma lectura que ya marca la
        // pill de PELIGRO, con su hora: un segundo rótulo solo se le encima.
        markPoint: {
          data:
            !ejePropio && alertasLectura
              ? []
              : pinesResumen(
                  datosDer,
                  serie,
                  "acumulado",
                  dAcum.color,
                  tema,
                  vista,
                ),
        },
        // El límite de la dosis vive en el eje derecho, así que su línea tiene
        // que colgar de esta serie y no de la lectura.
        markLine: ejePropio
          ? {
              silent: true,
              symbol: "none",
              data: limDer.map((l) => marcaLimite(l, tema)),
            }
          : undefined,
      },
      // Puentes y alertas se llaman como su curva: la leyenda oculta todo lo
      // que lleva el mismo nombre. Con otro nombre, al apagar las tres curvas
      // seguían los puntos rojos y la raya punteada del hueco.
      ...puenteHueco(lectura, serie, tema, 0, dLectura.titulo),
      ...puenteHueco(datos(serie, "media15"), serie, tema, 0, dMedia.titulo),
      ...puenteHueco(datosDer, serie, tema, ejePropio ? 1 : 0, dAcum.titulo),
      ...(alertasLectura ? [{ ...alertasLectura, name: dLectura.titulo }] : []),
    ],
  } as EChartOption;
}

/**
 * Un límite que no se dibujó, junto con la curva contra la que hay que leerlo.
 * El eje derecho lleva su propia escala —el acumulado vale centésimas de lo que
 * marca un pico—, así que comparar su límite con el máximo de la concentración
 * da un número que no tiene nada que ver con la línea que falta.
 */
export interface LimiteAusente {
  limite: Limite;
  /** Lo más lejos que llegó su propia curva: el mínimo en O₂, el máximo en el resto. */
  alcanzado: number | null;
  esAcumulado: boolean;
}

/**
 * Los límites que el gráfico combinado sí acaba dibujando, por eje. Es la
 * misma cuenta que hace `opcionCombinada`; se expone aparte porque la tarjeta
 * tiene que poder decir "aquí no hay ninguna raya" antes del dibujo, y no
 * después de que el ingeniero la haya buscado.
 */
export function limitesDibujadosCombinado(
  serie: Serie,
  defs: DefTrazo[],
  escala?: ModoEscala,
): {
  izquierdo: Limite[];
  derecho: Limite[];
  /** Los de cada eje que acabaron en la banda de arriba. */
  bandaIzq: Limite[];
  bandaDer: Limite[];
} {
  const ejePropio = serie.tipoAcumulado === "twa";
  const datosDer = datos(serie, "acumulado");
  const datosIzq = [
    ...datos(serie, "lectura"),
    ...datos(serie, "media15"),
    ...(ejePropio ? [] : datosDer),
  ];
  const izq = repartirLimites(
    limitesEje(serie, defs, "izquierdo"),
    datosIzq,
    escala,
  );
  const der = repartirLimites(
    limitesEje(serie, defs, "derecho"),
    datosDer,
    escala,
  );
  return {
    izquierdo: izq.dentro,
    derecho: der.dentro,
    bandaIzq: izq.banda,
    bandaDer: der.banda,
  };
}

/**
 * Límites que no se dibujan porque estirar el eje hasta ellos dejaría la curva
 * pegada al suelo. No se ocultan sin más: la pantalla los dice con palabras,
 * que para "el máximo del día fue 1.4 de un límite de 10" es más claro que una
 * raya recta.
 */
export function limitesFueraDeEscala(
  serie: Serie,
  defs: DefTrazo[],
  escala?: ModoEscala,
): LimiteAusente[] {
  const ejePropio = serie.tipoAcumulado === "twa";
  const datosDer = datos(serie, "acumulado");
  const datosIzq = [
    ...datos(serie, "lectura"),
    ...datos(serie, "media15"),
    ...(ejePropio ? [] : datosDer),
  ];
  const peor = (ds: Array<[number, number]>): number | null => {
    if (ds.length === 0) return null;
    const v = ds.map(([, x]) => x);
    return serie.tipoAcumulado === "minimo" ? Math.min(...v) : Math.max(...v);
  };
  return [
    ...repartirLimites(
      limitesEje(serie, defs, "izquierdo", false),
      datosIzq,
      escala,
    ).fuera.map((limite) => ({
      limite,
      // Cada límite contra su curva: el STEL contra la media de 15 min, no
      // contra el pico suelto (en H₂S decía 7 % del STEL con 1 ppm, cuando la
      // media llegó a 0.2: un 1 %).
      alcanzado:
        limite.clase === "stel"
          ? peor(datos(serie, "media15"))
          : peor(ejePropio ? datos(serie, "lectura") : datosIzq),
      esAcumulado: false,
    })),
    ...repartirLimites(
      limitesEje(serie, defs, "derecho", false),
      datosDer,
      escala,
    ).fuera.map((limite) => ({
      limite,
      alcanzado: peor(datosDer),
      esAcumulado: true,
    })),
  ];
}

/** Minutos entre la primera y la última lectura de la serie. */
export function duracionJornadaMin(serie: Serie): number {
  if (serie.puntos.length < 2) return 0;
  const a = aFecha(serie.puntos[0][0]).getTime();
  const b = aFecha(serie.puntos[serie.puntos.length - 1][0]).getTime();
  return Math.round((b - a) / MS_MIN);
}
