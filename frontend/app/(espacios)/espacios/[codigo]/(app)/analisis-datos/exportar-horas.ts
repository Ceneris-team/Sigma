import * as XLSX from "xlsx";
import type { Serie } from "@/modules/monitoreo/analisis-datos.api";
import { contarPorGas, evaluarBloque, type FilaBloque } from "./bloques-alarmas";
import { fmtMinutos, gasLabel } from "./formato";

/**
 * Exporta a Excel la tabla «Detalle hora a hora» tal como la pinta la
 * pantalla (HU-09, RQ-18, CP-028): el rango y el bloque elegidos en la tabla,
 * y arriba los filtros con que se consultó —equipo, gas, fechas de la página
 * y rango—, para que el archivo adjunto a un informe diga de dónde sale.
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
}

/** Una fila de la tabla con lo que no sale de la fila misma. */
export interface FilaExport {
  f: FilaBloque;
  /** Parte del bloque no se midió (`coberturaParcial`). */
  parcial: boolean;
  /** La justificación de la hora que va en esta fila, si va alguna. */
  justificacion: string | null;
}

type Celda = string | number | null;

/**
 * El mismo redondeo que `fmtValor`: dos decimales, o dos cifras significativas
 * por debajo de 0.1. `null` queda como celda vacía.
 */
const num = (v: number | null): number | null => {
  if (v === null || !Number.isFinite(v)) return null;
  if (v !== 0 && Math.abs(v) < 0.1) return Number(v.toPrecision(2));
  return Math.round(v * 100) / 100;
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

/** "2 · O₂ 1 · H₂S 1", o vacío si no empezó ninguna en el bloque. */
function alarmasDelBloque(f: FilaBloque): string {
  if (f.alarmas.length === 0) return "";
  const gases = contarPorGas(f.alarmas)
    .map(([g, n]) => `${gasLabel(g)} ${n}`)
    .join(" · ");
  return `${f.alarmas.length} · ${gases}`;
}

/**
 * La cabecera del archivo: los filtros visibles al exportar (HU-09 CA1). Las
 * horas van en celdas aparte, desde y hasta, para poder copiarlas.
 */
export function filasFiltros(filtros: FiltrosExport): Celda[][] {
  return [
    ["Detalle hora a hora · alarmas por rango"],
    ["Equipo", filtros.equipo],
    ["Gas", `${gasLabel(filtros.gas)} (${filtros.unidad})`],
    [
      "Fechas de la página",
      horaLocal(filtros.fechas.desde),
      horaLocal(filtros.fechas.hasta),
    ],
    [
      "Rango de la tabla",
      horaLocal(filtros.rango.desde),
      horaLocal(filtros.rango.hasta),
      "el fin no se incluye",
    ],
    ["Bloque", fmtMinutos(filtros.bloqueMin)],
    [
      "Alarmas",
      "de todos los gases del detector; cada una cuenta en el bloque en que empezó",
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

/** `2026-08-24T06:00:00` → `2026-08-24_0600`: sin dos puntos, que Windows no acepta. */
const horaArchivo = (iso: string) =>
  iso.slice(0, 16).replace("T", "_").replace(":", "");

/** Nombre del archivo: equipo, gas y rango, para no pisar otra descarga. */
export function nombreArchivoHoras(filtros: FiltrosExport): string {
  const { equipo, gas, rango } = filtros;
  return `hora-a-hora-${equipo}-${gas}-${horaArchivo(rango.desde)}_a_${horaArchivo(rango.hasta)}.xlsx`;
}

/** Arma el libro y lo descarga en el navegador. */
export function descargarHorasExcel(
  filas: FilaExport[],
  serie: Serie,
  filtros: FiltrosExport,
): void {
  const hoja = XLSX.utils.aoa_to_sheet(hojaHoras(filas, serie, filtros));
  hoja["!cols"] = [
    { wch: 20 },
    { wch: 17 },
    { wch: 17 },
    { wch: 11 },
    { wch: 12 },
    { wch: 13 },
    { wch: 12 },
    { wch: 14 },
    { wch: 30 },
    { wch: 18 },
    { wch: 60 },
  ];
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    libro,
    hoja,
    `${gasLabel(serie.gas)} hora a hora`.slice(0, 31),
  );
  XLSX.writeFile(libro, nombreArchivoHoras(filtros));
}
