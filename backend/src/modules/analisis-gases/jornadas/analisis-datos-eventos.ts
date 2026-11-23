import { sql, type SQL } from 'drizzle-orm';
import { normalizarTexto } from '../../../common/excel/excel-parsing.util';

/**
 * El export repite el mismo instante con varios eventos: las 06:39:28 llegan
 * como "Peak reading", "High threshold ended" y "All sensor threshold events
 * ended" con la misma lectura. Se guardan todos en `eventos`; esto decide cuál
 * queda en `evento`, el que se usa cuando hace falta uno solo.
 */
const PRIORIDAD_EVENTO: Record<string, number> = {
  'gas bump': 100,
  'high threshold detected': 90,
  'low threshold detected': 90,
  'peak reading': 80,
  'secondary mode peak reading': 75,
  'high threshold ended': 70,
  'low threshold ended': 70,
  'all sensor threshold events ended': 60,
  'changed mode': 50,
  'device status': 40,
  'logged on': 30,
  'logged off': 30,
  'check-in': 20,
  location: 10,
};
export function prioridadEvento(evento: string | null): number {
  if (!evento) return 0;
  return PRIORIDAD_EVENTO[normalizarTexto(evento)] ?? 15;
}

/** El más informativo de varios eventos; null si no hay ninguno. */
export function eventoPrincipal(eventos: string[]): string | null {
  return eventos.reduce<string | null>(
    (mejor, e) => (prioridadEvento(e) > prioridadEvento(mejor) ? e : mejor),
    null,
  );
}

/**
 * `prioridadEvento` en SQL, para elegir el evento principal al fusionar una
 * lectura que ya estaba guardada con la del archivo nuevo. Tiene que dar lo
 * mismo que la de TS: si no, el resultado dependería del orden en que se suben
 * los archivos, que es justo lo que se quiere evitar.
 */
export function prioridadEventoSql(columna: SQL): SQL {
  const casos = Object.entries(PRIORIDAD_EVENTO).map(
    ([e, p]) => sql`WHEN ${e} THEN ${p}::int`,
  );
  return sql`(CASE WHEN ${columna} IS NULL THEN 0 ELSE CASE lower(trim(${columna})) ${sql.join(casos, sql` `)} ELSE 15 END END)`;
}

/**
 * Eventos que son una prueba del equipo, no exposición del trabajador. El
 * "Gas bump" del 2026-08-24 05:59 (H2S 5.2 / SO2 6.6 / O₂ 18.9 ppm) es la
 * verificación con gas patrón: si entra crudo a la serie se convierte en la
 * peor excedencia del día.
 */
export const EVENTOS_PRUEBA = new Set([
  'gas bump',
  'bump test',
  'bump',
  'calibration',
  'calibracion',
  'cal check',
  'gas calibration',
]);
