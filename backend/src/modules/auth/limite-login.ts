/**
 * Límite de intentos de login por IP (HU-15, CA4).
 *
 * Complementa el bloqueo por cuenta (bloqueo-login.ts): éste frena a quien
 * prueba muchas contraseñas contra UNA cuenta; el límite por IP frena a quien
 * prueba contra muchas cuentas desde la misma conexión.
 *
 * Tiene que ser holgado: en el cambio de guardia decenas de monitoristas
 * entran a la vez desde la red de la mina o desde datos móviles con IP
 * compartida, y las pruebas de estrés con k6 hacen ráfagas de logins desde una
 * sola IP. Por eso se configura por entorno y `LOGIN_LIMITE_IP=0` lo apaga
 * (solo para QA de carga).
 *
 * La IP es `req.ip`, que solo es la del usuario si Express confía en los
 * proxies locales (`trust proxy`, ver arranque.ts). Responde 429 desde Nest,
 * nunca 503: el frontend toma un 5xx como "sin conexión" y abriría el login
 * offline.
 */

export interface PoliticaLimiteIp {
  /** Intentos de login permitidos por IP dentro de la ventana; 0 = sin límite. */
  limite: number;
  /** Duración de la ventana, en segundos. */
  ventanaSeg: number;
}

export const POLITICA_LIMITE_IP_POR_DEFECTO: PoliticaLimiteIp = {
  limite: 30,
  ventanaSeg: 60,
};

export const NOMBRE_LIMITE_LOGIN = 'login';

export const MENSAJE_LIMITE_LOGIN =
  'Demasiados intentos de inicio de sesión desde esta conexión. Espera un minuto e intenta de nuevo.';

function enteroNoNegativo(
  valor: string | undefined,
  porDefecto: number,
): number {
  if (valor === undefined || valor.trim() === '') return porDefecto;
  const n = Number(valor);
  return Number.isInteger(n) && n >= 0 ? n : porDefecto;
}

/** Se lee en cada petición: cambiarla solo pide reiniciar el proceso. */
export function politicaLimiteIp(
  env: NodeJS.ProcessEnv = process.env,
): PoliticaLimiteIp {
  const ventanaSeg = enteroNoNegativo(
    env.LOGIN_VENTANA_SEG,
    POLITICA_LIMITE_IP_POR_DEFECTO.ventanaSeg,
  );
  return {
    limite: enteroNoNegativo(
      env.LOGIN_LIMITE_IP,
      POLITICA_LIMITE_IP_POR_DEFECTO.limite,
    ),
    ventanaSeg:
      ventanaSeg > 0 ? ventanaSeg : POLITICA_LIMITE_IP_POR_DEFECTO.ventanaSeg,
  };
}

/**
 * Proxies en los que confía Express para leer la IP real de X-Forwarded-For.
 * En producción: nginx (443) → apache (80) → backend, los dos en 127.0.0.1,
 * así que `loopback` toma la primera IP que no sea local, contando desde el
 * final. No se puede falsificar: aunque el cliente mande su propio
 * X-Forwarded-For, nginx agrega la IP real al final.
 */
export function trustProxy(
  env: NodeJS.ProcessEnv = process.env,
): string | number | boolean {
  const valor = env.TRUST_PROXY?.trim();
  if (!valor) return 'loopback';
  if (valor === 'false') return false;
  if (/^\d+$/.test(valor)) return Number(valor);
  return valor;
}
