// Renovación del token de acceso (HU-19, SIG-227).
//
// El JWT de acceso dura minutos (cookie HttpOnly `sigma_token`); el refresh
// token rotativo vive en otra cookie HttpOnly (`sigma_refresh`). JS no lee
// ninguna de las dos: solo guarda CUÁNDO vence el acceso, que el backend
// devuelve en `expiresIn`, para renovarlo antes de que caduque.
//
// Tres caminos llegan aquí:
//   · el temporizador de `useRefrescoSesion` (antes de que venza);
//   · `apiFetch`, cuando una petición vuelve con 401;
//   · al volver a la pestaña o recuperar la red.
//
// Todas las llamadas comparten UNA petición por pestaña y, con Web Locks, una
// por navegador: la rotación invalida el refresh anterior y dos pestañas
// rotando a la vez harían que la segunda pareciera un robo. El backend tolera
// ese caso unos segundos (REFRESH_GRACIA_SEG), pero mejor no depender de ello.

import { getApiUrl } from './api-url';

const EXPIRA_KEY = 'sigma_sesion_expira';
const MARGEN_KEY = 'sigma_sesion_margen';
const LOCK = 'sigma-refresco-sesion';
/** Se renueva cuando faltan menos de esto para que venza el acceso… */
const MARGEN_MAXIMO_MS = 90_000;

/**
 * …o menos de un tercio de su vida, si es corta (JWT_ACCESS_MINUTOS=1 en
 * pruebas): con un margen fijo mayor que la vida del token, el temporizador
 * refrescaría en bucle.
 */
export function margenRefrescoMs(): number {
  try {
    const n = Number(localStorage.getItem(MARGEN_KEY));
    return Number.isFinite(n) && n > 0 ? n : MARGEN_MAXIMO_MS;
  } catch {
    return MARGEN_MAXIMO_MS;
  }
}

export function guardarExpiracionAcceso(expiresIn: unknown): void {
  const seg = typeof expiresIn === 'number' ? expiresIn : Number(expiresIn);
  if (!Number.isFinite(seg) || seg <= 0) return;
  try {
    localStorage.setItem(MARGEN_KEY, String(Math.min(MARGEN_MAXIMO_MS, (seg * 1000) / 3)));
    localStorage.setItem(EXPIRA_KEY, String(Date.now() + seg * 1000));
  } catch { /* storage no disponible */ }
}

export function leerExpiracionAcceso(): number | null {
  try {
    const n = Number(localStorage.getItem(EXPIRA_KEY));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export function olvidarExpiracionAcceso(): void {
  try {
    localStorage.removeItem(EXPIRA_KEY);
    localStorage.removeItem(MARGEN_KEY);
  } catch { /* storage no disponible */ }
}

export const CLAVE_EXPIRACION_ACCESO = EXPIRA_KEY;

/** Resultado de un intento: `sin-red` no significa que la sesión haya caducado. */
export type ResultadoRefresco = 'ok' | 'rechazado' | 'sin-red';

let enCurso: Promise<ResultadoRefresco> | null = null;

async function pedirRefresco(): Promise<ResultadoRefresco> {
  let res: Response;
  try {
    res = await fetch(`${getApiUrl()}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
    });
  } catch {
    return 'sin-red';
  }
  if (res.ok) {
    const data = (await res.json().catch(() => ({}))) as { expiresIn?: unknown };
    guardarExpiracionAcceso(data.expiresIn);
    return 'ok';
  }
  // 5xx: backend caído o el rewrite de Next sin destino. No es un rechazo de la sesión.
  if (res.status >= 500) return 'sin-red';
  olvidarExpiracionAcceso();
  return 'rechazado';
}

/**
 * Renueva el acceso. Con `soloSiVence`, otra pestaña puede haberlo hecho ya
 * mientras esta esperaba el lock: entonces no se repite.
 */
export function refrescarSesion(opts: { soloSiVence?: boolean } = {}): Promise<ResultadoRefresco> {
  if (enCurso) return enCurso;

  const tarea = async (): Promise<ResultadoRefresco> => {
    if (opts.soloSiVence) {
      const expira = leerExpiracionAcceso();
      if (expira && expira - Date.now() > margenRefrescoMs()) return 'ok';
    }
    return pedirRefresco();
  };

  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  const promesa: Promise<ResultadoRefresco> = (
    // `request` devuelve la promesa de la tarea ya resuelta; su tipo la anida.
    locks ? (locks.request(LOCK, tarea) as unknown as Promise<ResultadoRefresco>) : tarea()
  ).finally(() => {
    enCurso = null;
  });
  enCurso = promesa;
  return promesa;
}
