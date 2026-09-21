import type { OrigenLecturas } from "@/modules/monitoreo/analisis-datos.api";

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
