/**
 * HT-34-T01: configuración de la cola leída del entorno.
 *
 * - `REDIS_URL` (redis:// o rediss://): con ella la cola usa BullMQ y Redis;
 *   sin ella corre en línea, en memoria del proceso (desarrollo y pruebas).
 * - `COLA_TRABAJOS_INTENTOS` (def. 5), `COLA_TRABAJOS_ESPERA_MS` (def. 5000),
 *   `COLA_TRABAJOS_CONCURRENCIA` (def. 2), `COLA_TRABAJOS_PREFIJO` (def. sigma).
 */
import { createHash } from 'crypto';

export interface ConfigColaTrabajos {
  redisUrl: string | null;
  prefijo: string;
  intentos: number;
  esperaBaseMs: number;
  concurrencia: number;
  /** Completados se borran pasado este tiempo (s). */
  retencionCompletadosSeg: number;
  /** Fallidos (y la cola de fallos) se conservan este tiempo (s). */
  retencionFallidosSeg: number;
}

export const NOMBRE_COLA = 'trabajos';
export const NOMBRE_COLA_FALLOS = 'trabajos-fallidos';

const DIA_SEG = 24 * 60 * 60;

function entero(
  valor: string | undefined,
  porDefecto: number,
  min: number,
  max: number,
): number {
  if (valor === undefined || valor.trim() === '') return porDefecto;
  const n = Number(valor);
  if (!Number.isInteger(n) || n < min || n > max) return porDefecto;
  return n;
}

export function esRedisUrlValida(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      (u.protocol === 'redis:' || u.protocol === 'rediss:') && !!u.hostname
    );
  } catch {
    return false;
  }
}

export function leerConfigColaTrabajos(
  env: Record<string, string | undefined> = process.env,
): ConfigColaTrabajos {
  const url = env.REDIS_URL?.trim() || null;
  if (url && !esRedisUrlValida(url)) {
    throw new Error(
      'REDIS_URL no es válida: debe empezar con redis:// o rediss:// e incluir el host.',
    );
  }
  return {
    redisUrl: url,
    prefijo: env.COLA_TRABAJOS_PREFIJO?.trim() || 'sigma',
    intentos: entero(env.COLA_TRABAJOS_INTENTOS, 5, 1, 50),
    esperaBaseMs: entero(env.COLA_TRABAJOS_ESPERA_MS, 5000, 0, 3_600_000),
    concurrencia: entero(env.COLA_TRABAJOS_CONCURRENCIA, 2, 1, 50),
    retencionCompletadosSeg: DIA_SEG,
    retencionFallidosSeg: 14 * DIA_SEG,
  };
}

/** Backoff exponencial: espera antes del intento `intento + 1`. */
export function esperaReintento(
  esperaBaseMs: number,
  intentosHechos: number,
): number {
  return esperaBaseMs * 2 ** Math.max(0, intentosHechos - 1);
}

/**
 * Id del trabajo derivado de tipo + clave de idempotencia. BullMQ no admite `:`
 * en ids propios, así que se normaliza a un alfabeto seguro. Si hubo que
 * reemplazar caracteres se añade un hash corto del original, para que `a:b` y
 * `a_b` no terminen siendo el mismo trabajo.
 */
export function idTrabajo(tipo: string, claveIdempotencia: string): string {
  const original = `${tipo}--${claveIdempotencia}`;
  const limpio = original.replace(/[^A-Za-z0-9._-]/g, '_');
  if (limpio === original) return limpio;
  const hash = createHash('sha256').update(original).digest('hex').slice(0, 10);
  return `${limpio}--${hash}`;
}
