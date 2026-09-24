import type {
  AporteExport,
  OrigenLecturas,
  TipoExport,
} from "@/modules/monitoreo/analisis-datos.api";

/** Formato y etiquetas compartidas entre la página y sus piezas de presentación. */

const GAS_LABEL: Record<string, string> = {
  O2: "O₂",
  H2S: "H₂S",
  SO2: "SO₂",
  CO: "CO",
  LEL: "LEL",
  CO2: "CO₂",
  NO2: "NO₂",
  PID: "COV (PID)",
};

export function gasLabel(gas: string): string {
  return GAS_LABEL[gas] ?? gas;
}

export const ORIGEN: Record<
  OrigenLecturas,
  { nombre: string; extension: string; detalle: string; cadenciaMin: number }
> = {
  blackline: {
    nombre: "Blackline",
    extension: ".xlsx",
    detalle:
      "Excel reconocido por sus columnas Sensor Type / Date/Time / Device ID / Sensor Reading. El detector reporta cada 5 min.",
    cadenciaMin: 5,
  },
  crowcon: {
    nombre: "Crowcon",
    extension: ".csv",
    detalle:
      'CSV reconocido por su columna Time y una columna por gas (p. ej. "O2 (%vol)"). El detector reporta cada minuto; se promedia en intervalos de 5 min.',
    cadenciaMin: 1,
  },
};

/**
 * Qué es cada export de la consola y qué aporta. Los nombres de archivo son
 * orientativos a propósito: "PROMEDIO", "STEL" y "TWA" no son nombres de
 * Blackline sino los que alguien escribió al armar el pivot, así que la
 * plataforma reconoce el archivo por sus columnas, no por cómo se llame.
 */
export const TIPO_EXPORT: Record<
  TipoExport,
  { nombre: string; aporta: string }
> = {
  "device-log": {
    nombre: "Device Log",
    aporta: "El registro completo de la jornada con el tipo de evento.",
  },
  "device-report": {
    nombre: "Device Report",
    aporta:
      "Eventos del detector y la prueba con gas patrón, que se marca aparte.",
  },
  largo: {
    nombre: "Export con Sensor Reading",
    aporta: "El único que trae el STEL y el TWA de cada lectura.",
  },
  "pivot-promedio": {
    nombre: "Tabla de promedios",
    aporta:
      "Solo los límites del equipo: su serie está promediada por minuto y no es la del detector.",
  },
  "pivot-twa": {
    nombre: "Tabla de TWA",
    aporta: "Solo el TWA Limit del equipo: no trae lectura instantánea.",
  },
  crowcon: { nombre: "CSV de Crowcon", aporta: "Lecturas por minuto." },
  desconocido: { nombre: "Sin reconocer", aporta: "" },
};

/** Los cuatro aportes que el checklist de cobertura vigila. */
export const APORTE: Record<
  AporteExport,
  { nombre: string; falta: string }
> = {
  lecturas: {
    nombre: "Lecturas",
    falta: "Sin lecturas no hay serie que dibujar.",
  },
  eventos: {
    nombre: "Eventos del detector",
    falta:
      "Faltan las alarmas que registró el propio equipo y no se puede separar la prueba con gas patrón.",
  },
  exposicion: {
    nombre: "STEL y TWA por lectura",
    falta:
      "La exposición se calcula solo con lo medido, sin el acumulado que traía el equipo.",
  },
  limites: {
    nombre: "Límites del equipo",
    falta:
      "No se puede comparar el límite configurado en la plataforma con el que trae el detector.",
  },
};

/** Qué sacar de cada consola, en el orden en que conviene subirlo. */
export const EXPORTS_CONSOLA: Record<
  OrigenLecturas,
  { archivo: string; para: string }[]
> = {
  blackline: [
    { archivo: "Device Log", para: "el registro completo con los eventos" },
    { archivo: "Device Report", para: "los eventos y la prueba con gas" },
    { archivo: "Export con Sensor Reading", para: "el STEL y el TWA" },
    { archivo: "Tabla de promedios", para: "los límites del equipo" },
    { archivo: "Tabla de TWA", para: "el TWA Limit" },
  ],
  crowcon: [{ archivo: "Export CSV", para: "las lecturas por minuto" }],
};

export function escaparHtml(t: string): string {
  return t.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c,
  );
}

/** `YYYY-MM-DDTHH:mm:ss` (wall-clock) → Date en la zona del navegador, sin desplazar. */
export function aFecha(iso: string): Date {
  return new Date(iso);
}

export function fmtHora(iso: string): string {
  const d = aFecha(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("es-PE", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function fmtDia(iso: string): string {
  const d = aFecha(iso.length === 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("es-PE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function fmtValor(v: number | null | undefined, decimales = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return v.toLocaleString("es-PE", {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimales,
  });
}

export function fmtCambio(v: number | null): string {
  if (v === null) return "—";
  const s = fmtValor(Math.abs(v));
  return v > 0 ? `+${s}` : v < 0 ? `−${s}` : s;
}

export function fmtMinutos(min: number): string {
  if (min < 60) return `${fmtValor(min, 0)} min`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function fmtEntero(n: number): string {
  return n.toLocaleString("es-PE");
}
