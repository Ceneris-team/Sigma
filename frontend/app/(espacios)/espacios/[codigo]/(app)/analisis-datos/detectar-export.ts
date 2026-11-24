import * as XLSX from "xlsx";
import type { TipoExport } from "@/modules/monitoreo/analisis-datos.api";

/**
 * Qué export es un archivo, leído por sus columnas antes de subirlo. Replica
 * la detección del backend (`parsearExcel` / `parsearFilasAncho` en
 * analisis-datos-parser-blackline.ts y analisis-datos-parser-hanwei.ts) para que la ventana de subida sepa en qué
 * casilla va cada archivo aunque se llame distinto: "DATA 3571044063.xlsx" es
 * el Device Report y "STEL.xlsx" el export largo, y el nombre no lo garantiza.
 * Frontend y backend se despliegan por separado y no comparten el módulo: el
 * test `analisis-datos-detectar-export.contrato.spec.ts` del backend pasa el
 * mismo archivo por las dos detecciones y falla si dejan de coincidir.
 */

const LECTURA_CRUDA = ["sensor reading", "reading", "sensor reading (err adj)"];
const LECTURA_PROMEDIADA = [
  "promedio de sensor reading (err adj)",
  "promedio de sensor reading",
];
const TWA = ["twa reading", "promedio de twa reading"];
const FECHA_ANCHO = [
  "date/time",
  "date time",
  "datetime",
  "user_datetime",
  "user datetime",
  "fecha/hora",
];

/** Las del export de Hanwei (HU-04), en un Excel 97-2003. */
const HANWEI = ["channel", "gas", "unit", "alarm", "value", "date"];

const normalizar = (v: unknown) =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

const tiene = (fila: Set<string>, nombres: string[]) =>
  nombres.some((n) => fila.has(n));

export async function detectarExport(archivo: File): Promise<TipoExport> {
  if (archivo.name.toLowerCase().endsWith(".csv")) return "crowcon";
  let filas: unknown[][];
  try {
    const wb = XLSX.read(await archivo.arrayBuffer(), {
      type: "array",
      sheetRows: 21,
    });
    const hoja = wb.Sheets[wb.SheetNames[0]];
    if (!hoja) return "desconocido";
    filas = XLSX.utils.sheet_to_json<unknown[]>(hoja, {
      header: 1,
      blankrows: false,
    });
  } catch {
    return "desconocido";
  }

  const encabezados = filas.slice(0, 20).map((f) => new Set(f.map(normalizar)));

  // Cada extensión la lee un solo fabricante, igual que en el backend.
  if (/\.xls$/i.test(archivo.name))
    return encabezados.some((f) => HANWEI.every((c) => f.has(c)))
      ? "hanwei"
      : "desconocido";

  for (const f of encabezados)
    if (
      f.has("sensor type") &&
      tiene(f, [...LECTURA_CRUDA, ...LECTURA_PROMEDIADA])
    )
      return tiene(f, LECTURA_CRUDA) ? "largo" : "pivot-promedio";

  for (const f of encabezados)
    if (f.has("sensor type") && tiene(f, TWA)) return "pivot-twa";

  for (const f of encabezados) {
    const ancho = new Set(
      [...f].map((c) => c.replace(/_/g, " ").replace(/\s+/g, " ")),
    );
    const fecha = tiene(ancho, FECHA_ANCHO) || tiene(f, FECHA_ANCHO);
    const sensor =
      tiene(ancho, ["sensor 1 type", "sensor 1 gas"]) &&
      ancho.has("sensor 1 reading");
    if (fecha && sensor)
      return ancho.has("sensor 1 gas") ? "device-report" : "device-log";
  }
  return "desconocido";
}
