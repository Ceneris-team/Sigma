/**
 * Bloqueo temporal por intentos fallidos de inicio de sesión (HU-15).
 *
 * Reglas:
 *   · Cada contraseña equivocada suma 1 a `usuarios.intentos_fallidos`.
 *   · Al llegar a LOGIN_MAX_INTENTOS (5) se asigna `bloqueado_hasta` =
 *     ahora + LOGIN_BLOQUEO_MINUTOS (15). Mientras dure, el login responde
 *     "cuenta bloqueada" sin mirar la contraseña.
 *   · Vencido el bloqueo, el siguiente fallo vuelve a contar desde 1: sin
 *     esto, un solo error tras los 15 minutos volvería a bloquear la cuenta.
 *   · Un login correcto deja el contador en 0 y quita el bloqueo.
 *   · El bloqueo frena NUEVOS inicios de sesión; las sesiones ya abiertas
 *     siguen valiendo (si no, cualquiera podría sacar a un usuario de su
 *     sesión fallando 5 veces con su correo).
 *
 * El incremento es UN solo UPDATE … RETURNING calculado por PostgreSQL sobre
 * el valor que tiene la fila en ese momento: con peticiones simultáneas cada
 * una suma sobre la anterior (el UPDATE bloquea la fila hasta terminar) y no
 * hay lectura-modificación-escritura en JavaScript que se pueda pisar.
 *
 * El login correcto se cierra igual (SS-40): su UPDATE solo aplica si la cuenta
 * no está bloqueada en ese momento. Entre la primera revisión del bloqueo y el
 * resultado de bcrypt otras peticiones pueden haberla bloqueado; sin esta
 * condición, una ráfaga simultánea probaba muchas más contraseñas que el máximo.
 */
import { and, eq, isNull, lte, or, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { usuarios } from '../../db/schema';

export interface PoliticaBloqueo {
  /** Fallos seguidos que bloquean la cuenta. */
  maxIntentos: number;
  /** Duración del bloqueo, en minutos. */
  minutos: number;
}

export const POLITICA_BLOQUEO_POR_DEFECTO: PoliticaBloqueo = {
  maxIntentos: 5,
  minutos: 15,
};

function enteroPositivo(valor: string | undefined, porDefecto: number): number {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : porDefecto;
}

/** Se lee en cada login (no al cargar el módulo): cambiarla solo pide reiniciar. */
export function politicaBloqueo(
  env: NodeJS.ProcessEnv = process.env,
): PoliticaBloqueo {
  return {
    maxIntentos: enteroPositivo(
      env.LOGIN_MAX_INTENTOS,
      POLITICA_BLOQUEO_POR_DEFECTO.maxIntentos,
    ),
    minutos: enteroPositivo(
      env.LOGIN_BLOQUEO_MINUTOS,
      POLITICA_BLOQUEO_POR_DEFECTO.minutos,
    ),
  };
}

/** ¿Sigue vigente el bloqueo? */
export function estaBloqueado(
  bloqueadoHasta: string | null | undefined,
  ahora = new Date(),
): boolean {
  return (
    !!bloqueadoHasta && new Date(bloqueadoHasta).getTime() > ahora.getTime()
  );
}

/**
 * Minutos que faltan para que venza el bloqueo, redondeados hacia arriba
 * (mínimo 1, máximo la duración del bloqueo).
 *
 * El tope corrige la OBS-20: `bloqueado_hasta` lo fija now() de PostgreSQL y
 * aquí se compara con el reloj de Node. Si la base va unos milisegundos
 * adelantada, al 5º fallo quedaban 15 min y unos ms, y el redondeo mostraba
 * "16 minuto(s)".
 */
export function minutosRestantes(
  bloqueadoHasta: string,
  ahora = new Date(),
  maximo = politicaBloqueo().minutos,
): number {
  const restanteMs = new Date(bloqueadoHasta).getTime() - ahora.getTime();
  return Math.min(maximo, Math.max(1, Math.ceil(restanteMs / 60_000)));
}

export interface EstadoIntentos {
  intentos: number;
  bloqueadoHasta: string | null;
}

/** Registra un fallo de forma atómica y devuelve cómo quedó la cuenta. */
export async function registrarFalloLogin(
  dbx: Db,
  usuarioId: string,
  politica: PoliticaBloqueo = politicaBloqueo(),
): Promise<EstadoIntentos> {
  // Un bloqueo ya vencido no cuenta: el fallo de ahora es el primero de una serie nueva.
  const vencido = sql`(${usuarios.bloqueadoHasta} IS NOT NULL AND ${usuarios.bloqueadoHasta} <= now())`;
  const intentos = sql`(CASE WHEN ${vencido} THEN 1 ELSE ${usuarios.intentosFallidos} + 1 END)`;

  const [fila] = await dbx
    .update(usuarios)
    .set({
      intentosFallidos: sql`${intentos}`,
      bloqueadoHasta: sql`CASE
        WHEN ${intentos} >= ${politica.maxIntentos} THEN now() + make_interval(mins => ${politica.minutos})
        WHEN ${vencido} THEN NULL
        ELSE ${usuarios.bloqueadoHasta}
      END`,
    })
    .where(eq(usuarios.id, usuarioId))
    .returning({
      intentos: usuarios.intentosFallidos,
      bloqueadoHasta: usuarios.bloqueadoHasta,
    });

  return {
    intentos: fila?.intentos ?? 0,
    bloqueadoHasta: fila?.bloqueadoHasta ?? null,
  };
}

/**
 * Login correcto: contador a 0, sin bloqueo y último acceso.
 *
 * Devuelve `null` si quedó registrado. Si otra petición bloqueó la cuenta
 * mientras se comparaba la contraseña, no cambia nada y devuelve hasta cuándo
 * dura ese bloqueo: el login debe rechazarse.
 */
export async function registrarLoginExitoso(
  dbx: Db,
  usuarioId: string,
): Promise<string | null> {
  const [registrado] = await dbx
    .update(usuarios)
    .set({
      intentosFallidos: 0,
      bloqueadoHasta: null,
      ultimoAcceso: new Date().toISOString(),
    })
    .where(
      and(
        eq(usuarios.id, usuarioId),
        or(
          isNull(usuarios.bloqueadoHasta),
          lte(usuarios.bloqueadoHasta, sql`now()`),
        ),
      ),
    )
    .returning({ id: usuarios.id });
  if (registrado) return null;

  const [fila] = await dbx
    .select({ bloqueadoHasta: usuarios.bloqueadoHasta })
    .from(usuarios)
    .where(eq(usuarios.id, usuarioId));
  // Si alguien la desbloqueó justo ahora, se pide reintentar.
  return fila?.bloqueadoHasta ?? new Date().toISOString();
}

export function mensajeCuentaBloqueada(
  bloqueadoHasta: string,
  ahora = new Date(),
): string {
  const minutos = minutosRestantes(bloqueadoHasta, ahora);
  return `Cuenta bloqueada por varios intentos fallidos. Intenta nuevamente en ${minutos} minuto(s).`;
}
