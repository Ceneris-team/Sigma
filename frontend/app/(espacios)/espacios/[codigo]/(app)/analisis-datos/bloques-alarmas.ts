import type { EpisodioAlarma } from "@/modules/monitoreo/analisis-datos.api";

/**
 * Bloques del rango de alarmas de HU-02 y su contador.
 *
 * Todo en hora de pared `YYYY-MM-DDTHH:mm:ss`, igual que el backend: se opera
 * como si fuera UTC para que la zona del navegador no desplace nada.
 */

/** Duraciones que ofrece el selector; cualquier otra es "personalizada". */
export const DURACIONES_BLOQUE_MIN = [15, 30, 60] as const;

/** Tope de bloques que se pintan: más que esto no se puede leer. */
export const MAX_BLOQUES = 200;

/** El mismo tope del backend (`MAX_RANGO_ALARMAS_MS`). */
export const MAX_RANGO_DIAS = 31;

export interface BloqueAlarmas {
  inicio: string;
  /** Excluyente; el último bloque se corta en el fin del rango. */
  fin: string;
  /** Las que empiezan dentro del bloque: son las que cuenta. */
  alarmas: EpisodioAlarma[];
  /**
   * Las que empezaron antes y siguen sonando al abrir el bloque. Se enseñan
   * para que no parezca que el gas estaba en rango, pero no suman: cada
   * alarma cuenta una sola vez, en el bloque en que empezó.
   */
  enCurso: EpisodioAlarma[];
}

const ms = (t: string) => Date.parse(`${t}Z`);
const aTexto = (v: number) => new Date(v).toISOString().slice(0, 19);

/** `YYYY-MM-DDTHH:mm[:ss]` → `YYYY-MM-DDTHH:mm:ss`; `null` si no es una hora. */
export function normalizarHora(v: string): string | null {
  const t = v.trim().replace(" ", "T");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(t)) return null;
  const completo = t.length === 16 ? `${t}:00` : t;
  return Number.isNaN(ms(completo)) ? null : completo;
}

export function sumarMinutosHora(t: string, minutos: number): string {
  return aTexto(ms(t) + minutos * 60_000);
}

/** Minutos entre dos horas de pared. */
export function minutosEntre(desde: string, hasta: string): number {
  return (ms(hasta) - ms(desde)) / 60_000;
}

/** Por qué el rango no se puede consultar, o `null` si se puede. */
export function errorRango(
  desde: string | null,
  hasta: string | null,
  bloqueMin: number,
): string | null {
  if (!desde || !hasta) return "Indica la hora de inicio y de fin.";
  const span = minutosEntre(desde, hasta);
  if (span <= 0) return "La hora de fin debe ser posterior a la de inicio.";
  if (span > MAX_RANGO_DIAS * 1440)
    return `El rango no puede pasar de ${MAX_RANGO_DIAS} días.`;
  if (!Number.isFinite(bloqueMin) || bloqueMin < 1)
    return "La duración del bloque debe ser de al menos 1 minuto.";
  if (Math.ceil(span / bloqueMin) > MAX_BLOQUES)
    return `Salen más de ${MAX_BLOQUES} bloques: alarga el bloque o acorta el rango.`;
  return null;
}

/** Cuántas alarmas hay de cada gas, de más a menos y luego por nombre. */
export function contarPorGas(alarmas: EpisodioAlarma[]): [string, number][] {
  const m = new Map<string, number>();
  for (const a of alarmas) m.set(a.gas, (m.get(a.gas) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/**
 * Parte `[desde, hasta)` en bloques de `bloqueMin` y reparte las alarmas por
 * su `inicio`. Una alarma de las 11:00:00 justas es del bloque de las 11:00,
 * no del de las 10:00: el fin de cada bloque no se incluye.
 */
export function bloquesDeAlarmas(
  desde: string,
  hasta: string,
  bloqueMin: number,
  alarmas: EpisodioAlarma[],
): BloqueAlarmas[] {
  const fin = ms(hasta);
  const paso = bloqueMin * 60_000;
  const bloques: BloqueAlarmas[] = [];
  for (let t = ms(desde); t < fin && bloques.length < MAX_BLOQUES; t += paso) {
    const a = t;
    const b = Math.min(t + paso, fin);
    bloques.push({
      inicio: aTexto(a),
      fin: aTexto(b),
      alarmas: alarmas.filter((x) => ms(x.inicio) >= a && ms(x.inicio) < b),
      // Una alarma sin vuelta de una sola lectura tiene inicio = fin: si es
      // anterior al bloque, ya no está sonando en él.
      enCurso: alarmas.filter((x) => ms(x.inicio) < a && ms(x.fin) > a),
    });
  }
  return bloques;
}
