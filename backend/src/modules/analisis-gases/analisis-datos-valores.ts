import { parseFechaLocal } from './importacion/parsers/analisis-datos-parseo-comun';

export function num(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** `timestamp` sin zona → `YYYY-MM-DDTHH:mm:ss` (postgres-js lo entrega como string con espacio). */
export function iso(v: unknown): string {
  if (v instanceof Date) return parseFechaLocal(v) ?? '';
  return typeof v === 'string' ? v.replace(' ', 'T').slice(0, 19) : '';
}

/**
 * Rango del filtro de fechas de la pantalla. Cada extremo llega como día
 * (`2026-08-24`) o con hora (`2026-08-24T05:35:23`, los segundos opcionales).
 * Un `hasta` sin hora incluye todo ese día; con hora, incluye ese segundo.
 * `hastaExcl` es el corte para `fecha_local < hastaExcl`.
 */
export function rangoFechas(
  desde?: string | null,
  hasta?: string | null,
): { desde: string | null; hastaExcl: string | null } {
  const normal = (v?: string | null) => {
    const t = v?.trim();
    if (!t) return null;
    return parseFechaLocal(t.length === 10 ? `${t} 00:00` : t);
  };
  const d = normal(desde);
  const h = normal(hasta);
  const soloDia = (hasta?.trim().length ?? 0) === 10;
  return {
    desde: d,
    hastaExcl: h
      ? parseFechaLocal(
          new Date(Date.parse(`${h}Z`) + (soloDia ? 86_400_000 : 1000)),
        )
      : null,
  };
}

/** Intervalo de reporte de los detectores Blackline. */
export const CADENCIA_MIN = 5;
