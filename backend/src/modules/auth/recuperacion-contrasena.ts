/**
 * Recuperación de contraseña por correo (HU-19, SIG-228).
 *
 *   1. POST /auth/recuperar-contrasena {email}: si la cuenta existe y está
 *      activa, se genera un token aleatorio de un solo uso, se guarda su
 *      SHA-256 en `usuarios.token_reset` con vencimiento
 *      RESET_CONTRASENA_MINUTOS (30) y se envía el enlace por correo.
 *      La respuesta es SIEMPRE la misma, exista o no el correo: si cambiara,
 *      serviría para averiguar qué correos tienen cuenta.
 *   2. POST /auth/restablecer-contrasena {token, password}: consume el token
 *      en un único UPDATE (no se puede usar dos veces), guarda la contraseña
 *      nueva, quita el bloqueo por intentos (HU-15) y cierra todas las
 *      sesiones abiertas: quien tuviera la contraseña vieja queda fuera.
 *
 * Un correo nuevo invalida el enlace anterior (se pisa el hash). Para que nadie
 * use el formulario para llenarle el buzón a otro, no se envía otro enlace
 * mientras el último tenga menos de RESET_REENVIO_SEG (60) segundos.
 */
import { and, eq, gt, sql } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { usuarios } from '../../db/schema';
import { generarTokenOpaco, hashToken } from './sesiones';

export interface PoliticaRecuperacion {
  /** Vida del enlace, en minutos. */
  minutos: number;
  /** Espera mínima entre dos enlaces para la misma cuenta, en segundos. */
  reenvioSeg: number;
}

export const POLITICA_RECUPERACION_POR_DEFECTO: PoliticaRecuperacion = {
  minutos: 30,
  reenvioSeg: 60,
};

function enteroPositivo(valor: string | undefined, porDefecto: number): number {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : porDefecto;
}

export function politicaRecuperacion(
  env: NodeJS.ProcessEnv = process.env,
): PoliticaRecuperacion {
  const d = POLITICA_RECUPERACION_POR_DEFECTO;
  return {
    minutos: enteroPositivo(env.RESET_CONTRASENA_MINUTOS, d.minutos),
    reenvioSeg: enteroPositivo(env.RESET_REENVIO_SEG, d.reenvioSeg),
  };
}

export const MENSAJE_RECUPERACION_ENVIADA =
  'Si el correo está registrado, te enviamos un enlace para restablecer la contraseña. ' +
  'Revisa tu bandeja de entrada y la carpeta de spam.';

export const MENSAJE_ENLACE_INVALIDO =
  'El enlace para restablecer la contraseña no es válido o ya venció. Solicita uno nuevo.';

// ── Política de contraseña ───────────────────────────────────────────────────

export const CONTRASENA_MIN = 8;
/** bcrypt solo mira los primeros 72 bytes: más allá, el resto no cuenta. */
export const CONTRASENA_MAX_BYTES = 72;

/**
 * Devuelve el motivo por el que la contraseña no sirve, o null si cumple.
 * Reglas: 8 caracteres o más, hasta 72 bytes, al menos una letra y un número,
 * y distinta del correo.
 */
export function validarContrasena(
  password: string,
  email?: string,
): string | null {
  if (typeof password !== 'string' || password.length < CONTRASENA_MIN) {
    return `La contraseña debe tener al menos ${CONTRASENA_MIN} caracteres.`;
  }
  if (Buffer.byteLength(password, 'utf8') > CONTRASENA_MAX_BYTES) {
    return `La contraseña no puede pasar de ${CONTRASENA_MAX_BYTES} bytes (unos ${CONTRASENA_MAX_BYTES} caracteres sin tildes).`;
  }
  if (!/\p{L}/u.test(password) || !/\p{N}/u.test(password)) {
    return 'La contraseña debe combinar letras y números.';
  }
  if (email && password.trim().toLowerCase() === email.trim().toLowerCase()) {
    return 'La contraseña no puede ser igual al correo.';
  }
  return null;
}

// ── Token del enlace ─────────────────────────────────────────────────────────

export interface CuentaParaRecuperar {
  id: string;
  email: string;
  nombres: string;
}

/**
 * Genera el token del enlace para la cuenta del correo, si existe, está activa
 * y no se le envió otro hace menos de `reenvioSeg`. Devuelve null en cualquier
 * otro caso (quien llama responde lo mismo de todas formas).
 */
export async function emitirTokenRecuperacion(
  dbx: Db,
  email: string,
  politica: PoliticaRecuperacion = politicaRecuperacion(),
): Promise<{ cuenta: CuentaParaRecuperar; token: string } | null> {
  const token = generarTokenOpaco();
  const vence = sql`now() + make_interval(mins => ${politica.minutos})`;
  // El último enlace se emitió en (token_reset_expira - minutos). Si fue hace
  // menos de reenvioSeg, no se manda otro.
  const reenvioPermitido = sql`(
    ${usuarios.tokenResetExpira} IS NULL
    OR ${usuarios.tokenResetExpira} - make_interval(mins => ${politica.minutos})
       <= now() - make_interval(secs => ${politica.reenvioSeg})
  )`;

  const [fila] = await dbx
    .update(usuarios)
    .set({ tokenReset: hashToken(token), tokenResetExpira: sql`${vence}` })
    .where(
      and(
        sql`lower(${usuarios.email}) = ${email.trim().toLowerCase()}`,
        eq(usuarios.activo, true),
        reenvioPermitido,
      ),
    )
    .returning({
      id: usuarios.id,
      email: usuarios.email,
      nombres: usuarios.nombres,
    });

  return fila ? { cuenta: fila, token } : null;
}

/** Cuenta dueña de un token vigente, sin consumirlo (para validar la contraseña contra su correo). */
export async function cuentaDelToken(
  dbx: Db,
  token: string,
): Promise<CuentaParaRecuperar | null> {
  const [fila] = await dbx
    .select({
      id: usuarios.id,
      email: usuarios.email,
      nombres: usuarios.nombres,
    })
    .from(usuarios)
    .where(
      and(
        eq(usuarios.tokenReset, hashToken(token)),
        gt(usuarios.tokenResetExpira, sql`now()`),
        eq(usuarios.activo, true),
      ),
    )
    .limit(1);
  return fila ?? null;
}

/**
 * Consume el token y guarda la contraseña nueva (ya hasheada con bcrypt).
 * Devuelve la cuenta o null si el token no vale. Un solo UPDATE: dos envíos
 * simultáneos del mismo enlace no pueden usarlo los dos.
 */
export async function consumirTokenRecuperacion(
  dbx: Pick<Db, 'update'>,
  token: string,
  passwordHash: string,
): Promise<CuentaParaRecuperar | null> {
  const [fila] = await dbx
    .update(usuarios)
    .set({
      passwordHash,
      tokenReset: null,
      tokenResetExpira: null,
      intentosFallidos: 0,
      bloqueadoHasta: null,
      updatedAt: sql`now()`,
    })
    .where(
      and(
        eq(usuarios.tokenReset, hashToken(token)),
        gt(usuarios.tokenResetExpira, sql`now()`),
        eq(usuarios.activo, true),
      ),
    )
    .returning({
      id: usuarios.id,
      email: usuarios.email,
      nombres: usuarios.nombres,
    });
  return fila ?? null;
}
