import * as XLSX from "xlsx";
import type {
  HoraAgregada,
  Serie,
} from "@/modules/monitoreo/analisis-datos.api";
import { gasLabel } from "./formato";

/**
 * Exporta a Excel la tabla «Detalle hora a hora» tal como la pinta la
 * pantalla (RQ-18, CP-028). Las celdas numéricas van como número —para poder
 * sumarlas o graficarlas en Excel— redondeadas a los mismos dos decimales que
 * muestra `fmtValor`, y la unidad va en la cabecera de cada columna.
 *
 * El estado se escribe con las mismas palabras que los chips de la tabla.
 */

/** Las etiquetas del estado de una hora, en el orden en que la tabla las pinta. */
export function estadoDeHora(h: HoraAgregada, serie: Serie): string[] {
  const u = serie.umbral;
  const bajoMin =
    u.limiteInferior !== null && h.minimo !== null && h.minimo <= u.limiteInferior;
  const sobreMax =
    u.limiteSuperior !== null && h.maximo !== null && h.maximo >= u.limiteSuperior;
  const bajaCobertura = h.coberturaMin < 15;
  const estado: string[] = [];
  if (h.fueraLimite)
    estado.push(bajoMin ? "Bajo mínimo" : sobreMax ? "Sobre máximo" : "Fuera de límite");
  if (h.inflexion) estado.push("Inflexión");
  if (bajaCobertura) estado.push("Baja cobertura");
  if (estado.length === 0) estado.push("Normal");
  return estado;
}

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

/** Las horas que pinta la tabla: las que tienen alguna lectura. */
const horasMedidas = (serie: Serie) => serie.horas.filter((h) => h.lecturas > 0);

/** Las filas de la hoja: cabecera y una fila por hora medida. */
export function filasHoras(serie: Serie): (string | number | null)[][] {
  const un = serie.unidad;
  const cabecera = [
    "Hora",
    "Lecturas",
    `Intervalos (de ${serie.puntosPorHora})`,
    `Mínimo (${un})`,
    `Promedio (${un})`,
    `Máximo (${un})`,
    `Δ vs. hora previa (${un})`,
    "Estado",
    "Justificación",
  ];
  const filas = horasMedidas(serie).map((h) => [
    horaLocal(h.hora),
    h.lecturas,
    h.intervalos,
    num(h.minimo),
    num(h.promedio),
    num(h.maximo),
    num(h.cambio),
    estadoDeHora(h, serie).join(" · "),
    h.justificacion ?? "",
  ]);
  return [cabecera, ...filas];
}

/** Nombre del archivo: equipo, gas y rango, para no pisar otra descarga. */
export function nombreArchivoHoras(serie: Serie): string {
  const dias = horasMedidas(serie).map((h) => h.hora.slice(0, 10));
  const rango =
    dias.length === 0
      ? "sin-datos"
      : dias[0] === dias[dias.length - 1]
        ? dias[0]
        : `${dias[0]}_a_${dias[dias.length - 1]}`;
  return `hora-a-hora-${serie.equipo}-${serie.gas}-${rango}.xlsx`;
}

/** Arma el libro y lo descarga en el navegador. */
export function descargarHorasExcel(serie: Serie): void {
  const hoja = XLSX.utils.aoa_to_sheet(filasHoras(serie));
  hoja["!cols"] = [
    { wch: 17 },
    { wch: 9 },
    { wch: 11 },
    { wch: 12 },
    { wch: 13 },
    { wch: 12 },
    { wch: 14 },
    { wch: 26 },
    { wch: 60 },
  ];
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, `${gasLabel(serie.gas)} hora a hora`.slice(0, 31));
  XLSX.writeFile(libro, nombreArchivoHoras(serie));
}
