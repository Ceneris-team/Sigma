import type {
  EpisodioAlarma,
  Serie,
  SimulacionSerie,
} from "@/modules/monitoreo/analisis-datos.api";
import { ROTULO_SIMULACION, textoCambio } from "./simulacion";
import {
  coberturaParcial,
  evaluarBloque,
  horaDeLaFila,
  justificacionDeAlarma,
  resumenGases,
  type FilaBloque,
} from "./bloques-alarmas";
import { explicarUnidad, fmtDuracion, fmtMinutos, gasLabel } from "./formato";
import { escribirLibro } from "./libro-excel";

/**
 * Exporta a Excel la tabla «Detalle hora a hora» tal como la pinta la
 * pantalla (HU-09, RQ-18, CP-028): el rango y el bloque elegidos en la tabla,
 * y arriba los filtros con que se consultó —equipo, gas, fechas de la página
 * y rango—, para que el archivo adjunto a un informe diga de dónde sale.
 *
 * El libro trae dos hojas: «Alarmas», una fila por alarma del rango (HU-09
 * CA2), y la tabla por bloques.
 *
 * Las celdas numéricas van como número —para poder sumarlas o graficarlas en
 * Excel— redondeadas a los mismos dos decimales que muestra `fmtValor`, y la
 * unidad va en la cabecera de cada columna. El estado se escribe con las
 * mismas palabras que los chips de la tabla.
 */

/** Lo que estaba elegido en la pantalla al pedir el export. */
export interface FiltrosExport {
  equipo: string;
  gas: string;
  unidad: string;
  /** Las fechas de la barra de filtros de la página. */
  fechas: { desde: string; hasta: string };
  /** El rango de la tabla; `hasta` no se incluye, como en la consulta. */
  rango: { desde: string; hasta: string };
  bloqueMin: number;
  /** HU-18: el export sale de un escenario simulado y lo dice en cada hoja. */
  simulacion?: SimulacionSerie | null;
}

/** Una fila de la tabla con lo que no sale de la fila misma. */
export interface FilaExport {
  f: FilaBloque;
  /** Parte del bloque no se midió (`coberturaParcial`). */
  parcial: boolean;
  /** La justificación de la hora que va en esta fila, si va alguna. */
  justificacion: string | null;
}

/** Una alarma con la justificación que se ve en pantalla. */
export interface AlarmaExport {
  a: EpisodioAlarma;
  justificacion: string | null;
}

/** Lo que se descarga: las filas de la tabla y las alarmas del rango. */
export interface ContenidoExport {
  filas: FilaExport[];
  /** Las que empezaron en el rango, en orden de inicio. */
  alarmas: AlarmaExport[];
  /** El backend cortó la consulta y faltan alarmas. */
  truncado: boolean;
}

type Celda = string | number | null;

const dosDecimales = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
  useGrouping: false,
});
const dosCifras = new Intl.NumberFormat("en-US", {
  maximumSignificantDigits: 2,
  useGrouping: false,
});

/**
 * El mismo redondeo que `fmtValor`: dos decimales, o dos cifras significativas
 * por debajo de 0.1. `null` queda como celda vacía. Se redondea con `Intl`,
 * como `fmtValor`, y no con `Math.round(v * 100)`: un promedio de 0.67499…
 * da 67.5 al multiplicar y la celda decía 0.68 donde la pantalla dice 0.67.
 */
const num = (v: number | null): number | null => {
  if (v === null || !Number.isFinite(v)) return null;
  if (v !== 0 && Math.abs(v) < 0.1) return Number(dosCifras.format(v));
  return Number(dosDecimales.format(v));
};

/** `2026-08-24T06:00:00` → `2026-08-24 06:00`: la hora de reloj, sin zona. */
const horaLocal = (iso: string) => iso.slice(0, 16).replace("T", " ");

/** Las etiquetas del estado de un bloque, en el orden en que la tabla las pinta. */
export function estadoDeBloque(
  { f, parcial }: FilaExport,
  serie: Serie,
  bloqueMin: number,
): string[] {
  const e = evaluarBloque(f, serie.umbral, bloqueMin, serie.cadenciaMin);
  const estado: string[] = [];
  if (f.intervalos === 0) estado.push("Sin medición");
  if (e.fueraLimite) estado.push(e.bajoMin ? "Bajo mínimo" : "Sobre máximo");
  if (e.inflexion) estado.push("Inflexión");
  if (f.intervalos > 0 && e.bajaCobertura) estado.push("Baja cobertura");
  if (parcial && !e.bajaCobertura) estado.push("Cobertura parcial");
  if (f.intervalos > 0 && estado.length === 0) estado.push("Normal");
  return estado;
}

/**
 * Con las mismas palabras que el contador de la tabla: "1 alarma · O₂",
 * "3 alarmas · O₂ 2 · H₂S 1", o vacío si no empezó ninguna en el bloque.
 */
function alarmasDelBloque(f: FilaBloque): string {
  const n = f.alarmas.length;
  if (n === 0) return "";
  return `${n} ${n === 1 ? "alarma" : "alarmas"} · ${resumenGases(f.alarmas)}`;
}

/**
 * El fin del rango no se incluye, dicho con horas: "hasta las 18:59:59 (las
 * 19:00 ya son del siguiente rango)". Así una alarma de las 19:00 justas no
 * sale en dos exports seguidos.
 */
export function notaFin(hasta: string): string {
  const ultimo = new Date(Date.parse(`${hasta.slice(0, 19)}Z`) - 1000)
    .toISOString()
    .slice(11, 19);
  return `hasta las ${ultimo} (las ${hasta.slice(11, 16)} ya son del siguiente rango)`;
}

/**
 * La cabecera del archivo: los filtros visibles al exportar (HU-09 CA1). Las
 * horas van en celdas aparte, desde y hasta, para poder copiarlas.
 */
export function filasFiltros(filtros: FiltrosExport): Celda[][] {
  const sim = filtros.simulacion;
  return [
    [
      sim
        ? `Detalle hora a hora · alarmas por rango · ${ROTULO_SIMULACION}`
        : "Detalle hora a hora · alarmas por rango",
    ],
    // HU-18: lo primero que se lee, antes que los filtros.
    ...(sim
      ? [
          [
            `${ROTULO_SIMULACION}: los estados se evaluaron con límites de prueba, no con los vigentes. No se guardó nada.`,
          ],
          ...(sim.cambios.length === 0
            ? [["Escenario", "Igual a lo vigente"]]
            : sim.cambios.map((c) => [
                "Escenario",
                textoCambio(c, filtros.unidad),
              ])),
        ]
      : []),
    ["Equipo", filtros.equipo],
    ["Gas", gasLabel(filtros.gas)],
    ["Unidad", explicarUnidad(filtros.unidad)],
    [
      "Fechas de la página",
      horaLocal(filtros.fechas.desde),
      horaLocal(filtros.fechas.hasta),
    ],
    [
      "Rango de la tabla",
      horaLocal(filtros.rango.desde),
      horaLocal(filtros.rango.hasta),
      notaFin(filtros.rango.hasta),
    ],
    ["Bloque", fmtMinutos(filtros.bloqueMin)],
    [
      "Alarmas",
      "Cuenta las alarmas de todos los gases del detector, cada una una sola vez",
    ],
  ];
}

/** La tabla: cabecera y una fila por bloque del rango. */
export function filasBloques(
  filas: FilaExport[],
  serie: Serie,
  bloqueMin: number,
): Celda[][] {
  const un = serie.unidad;
  const puntos = Math.round(bloqueMin / serie.cadenciaMin);
  const cabecera = [
    "Inicio",
    "Fin",
    "Lecturas",
    `Intervalos (de ${puntos})`,
    `Mínimo (${un})`,
    `Promedio (${un})`,
    `Máximo (${un})`,
    `Δ vs. bloque previo (${un})`,
    "Estado",
    "Alarmas",
    "Justificación",
  ];
  const cuerpo = filas.map((x) => [
    horaLocal(x.f.inicio),
    horaLocal(x.f.fin),
    x.f.lecturas,
    x.f.intervalos,
    num(x.f.minimo),
    num(x.f.promedio),
    num(x.f.maximo),
    num(x.f.cambio),
    estadoDeBloque(x, serie, bloqueMin).join(" · "),
    alarmasDelBloque(x.f),
    x.justificacion ?? "",
  ]);
  return [cabecera, ...cuerpo];
}

/** Toda la hoja: los filtros, una fila en blanco y la tabla. */
export function hojaHoras(
  filas: FilaExport[],
  serie: Serie,
  filtros: FiltrosExport,
): Celda[][] {
  return [
    ...filasFiltros(filtros),
    [],
    ...filasBloques(filas, serie, filtros.bloqueMin),
  ];
}

/** `2026-08-24T06:39:14` → `2026-08-24 06:39:14`: las alarmas duran segundos. */
const horaSegundos = (iso: string) => iso.slice(0, 19).replace("T", " ");

/**
 * La duración con lo que de verdad sostienen las lecturas, igual que el
 * registro de la jornada: medida, un máximo o un mínimo según `cierre`.
 */
export function textoDuracion(a: EpisodioAlarma): string {
  const d = fmtDuracion(a.duracionSeg);
  if (a.cierre === "aproximado") return d ? `hasta ${d}` : "";
  if (a.cierre === "sin-lectura")
    return d ? `${d} o más` : "sin lectura de vuelta";
  return d;
}

const CIERRE: Record<EpisodioAlarma["cierre"], string> = {
  medido: "Medido",
  aproximado: "Aproximado (la duración es un máximo)",
  "sin-lectura": "Sin lectura de vuelta (la duración es un mínimo)",
};

/**
 * Una fila por alarma (HU-09 CA2): inicio, fin, duración, valor y límite, con
 * la unidad en su propia columna porque se mezclan gases.
 */
export function filasAlarmas(alarmas: AlarmaExport[]): Celda[][] {
  const cabecera = [
    "Gas",
    "Nivel",
    "Inicio",
    "Fin",
    "Duración (s)",
    "Duración",
    "Cierre",
    "Valor",
    "Valor a las",
    "Límite",
    "Unidad",
    "Sentido",
    "Lecturas fuera",
    "Anotado por el detector",
    "Justificación",
  ];
  const cuerpo = alarmas.map(({ a, justificacion }) => [
    gasLabel(a.gas),
    a.nivel === "alta" ? "Alarma alta" : "Alarma baja",
    horaSegundos(a.inicio),
    horaSegundos(a.fin),
    a.duracionSeg,
    textoDuracion(a),
    CIERRE[a.cierre],
    num(a.pico),
    horaSegundos(a.picoEn),
    num(a.umbral),
    a.unidad,
    a.sentido === "bajo" ? "Por debajo del límite" : "Por encima del límite",
    a.lecturas,
    a.eventos.join(", "),
    justificacion ?? "",
  ]);
  return [cabecera, ...cuerpo];
}

/** La hoja de alarmas: los filtros, el aviso si faltan y una fila por alarma. */
export function hojaAlarmas(
  { alarmas, truncado }: ContenidoExport,
  filtros: FiltrosExport,
): Celda[][] {
  const aviso: Celda[][] = [
    [
      alarmas.length === 0
        ? "Ninguna alarma empezó en el rango."
        : `${alarmas.length} ${alarmas.length === 1 ? "alarma empezó" : "alarmas empezaron"} en el rango.`,
    ],
  ];
  if (truncado)
    aviso.push([
      "El rango trae más alarmas de las que se pueden consultar: faltan alarmas; acórtalo para tenerlas todas.",
    ]);
  // La hoja mezcla gases: cada unidad que aparece en la columna Unidad,
  // explicada, y no solo la del gas elegido.
  const unidades = [...new Set(alarmas.map(({ a }) => a.unidad))];
  const leyenda: Celda[][] = unidades.length
    ? [["Unidades de las alarmas", unidades.map(explicarUnidad).join(" · ")]]
    : [];
  return [
    ...filasFiltros(filtros),
    ...leyenda,
    ...aviso,
    [],
    ...filasAlarmas(alarmas),
  ];
}

/** `2026-08-24T06:00:00` → `2026-08-24_0600`: sin dos puntos, que Windows no acepta. */
const horaArchivo = (iso: string) =>
  iso.slice(0, 16).replace("T", "_").replace(":", "");

/** Nombre del archivo: equipo, gas y rango, para no pisar otra descarga. */
export function nombreArchivoHoras(filtros: FiltrosExport): string {
  const { equipo, gas, rango } = filtros;
  const prefijo = filtros.simulacion ? "SIMULADO-" : "";
  return `${prefijo}hora-a-hora-${equipo}-${gas}-${horaArchivo(rango.desde)}_a_${horaArchivo(rango.hasta)}.xlsx`;
}

/**
 * Lo que se exporta, sacado de las mismas filas que pinta la tabla: la
 * cobertura y la justificación de cada bloque, y las alarmas que cuentan los
 * bloques —las que empezaron en el rango, cada una una vez— con lo escrito en
 * el registro de la jornada.
 */
export function contenidoExport({
  filas,
  serie,
  bloqueMin,
  justificacionPorAlarma,
  truncado,
}: {
  filas: FilaBloque[];
  serie: Serie;
  bloqueMin: number;
  justificacionPorAlarma: Map<string, string | null>;
  truncado: boolean;
}): ContenidoExport {
  const fuentes = {
    malla: serie.intervalos,
    puntos: serie.puntos,
    eventos: serie.eventos,
    huecos: serie.huecos,
    cadenciaMin: serie.cadenciaMin,
  };
  return {
    filas: filas.map((f) => ({
      f,
      parcial: coberturaParcial(f, fuentes),
      justificacion:
        horaDeLaFila(f, bloqueMin, serie.horas)?.justificacion ?? null,
    })),
    alarmas: filas.flatMap((f) =>
      f.alarmas.map((a) => ({
        a,
        justificacion: justificacionDeAlarma(a, justificacionPorAlarma),
      })),
    ),
    truncado,
  };
}

/** Una hoja del libro: su nombre, sus celdas y el ancho de cada columna. */
export interface HojaLibro {
  nombre: string;
  /** Qué tabla lleva: decide los colores de cada columna (`libro-excel.ts`). */
  tipo: "alarmas" | "bloques";
  filas: Celda[][];
  /** Índice de la fila de cabecera de la tabla, debajo de los filtros. */
  cabecera: number;
  anchos: number[];
}

/** La fila de cabecera: la primera con todas las columnas de la tabla. */
const filaCabecera = (filas: Celda[][]) => filas.findIndex((f) => f.length > 4);

/**
 * El libro entero sin escribirlo: nombre del archivo y hojas. Es lo que
 * comprueba CP-028; `descargarHorasExcel` solo lo pasa a .xlsx.
 */
export function libroHoras(
  contenido: ContenidoExport,
  serie: Serie,
  filtros: FiltrosExport,
): { nombre: string; hojas: HojaLibro[] } {
  const alarmas = hojaAlarmas(contenido, filtros);
  const bloques = hojaHoras(contenido.filas, serie, filtros);
  return {
    nombre: nombreArchivoHoras(filtros),
    hojas: [
      {
        nombre: "Alarmas",
        tipo: "alarmas",
        filas: alarmas,
        cabecera: filaCabecera(alarmas),
        // B y C también llevan las horas del rango en los filtros.
        // B y C llevan además las horas de los filtros en Consolas negrita.
        anchos: [22, 23, 23, 20, 13, 20, 44, 10, 20, 10, 9, 22, 15, 42, 50],
      },
      {
        nombre: `${gasLabel(serie.gas)} hora a hora`.slice(0, 31),
        tipo: "bloques",
        filas: bloques,
        cabecera: filaCabecera(bloques),
        anchos: [22, 23, 23, 11, 14, 14, 15, 14, 32, 18, 50],
      },
    ],
  };
}

/**
 * Arma el libro con sus colores y lo descarga en el navegador. La librería
 * se carga al pulsar el botón: no pesa en la página de quien no exporta.
 */
export async function descargarHorasExcel(
  contenido: ContenidoExport,
  serie: Serie,
  filtros: FiltrosExport,
): Promise<void> {
  const mod = await import("exceljs");
  const ExcelJS = "default" in mod ? mod.default : mod;
  const libro = libroHoras(contenido, serie, filtros);
  const datos = await escribirLibro(ExcelJS, libro, serie.umbral);
  const url = URL.createObjectURL(
    new Blob([datos], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = libro.nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
