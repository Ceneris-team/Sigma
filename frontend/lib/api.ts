// Cliente HTTP del frontend.
// Auth: el navegador manda automáticamente la cookie HttpOnly `sigma_token`
// gracias a `credentials: 'include'`. No leemos ni almacenamos el token en JS.

import { getApiUrl } from './api-url';
import { headersPrograma } from './programa-activo';
import { olvidarExpiracionAcceso, refrescarSesion } from './sesion-refresco';

type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

interface FetchOptions {
  responseType?: 'blob';
  method?: HttpMethod;
  body?: unknown;
  /**
   * Si por alguna razón hace falta forzar un Bearer (tests, integraciones),
   * se puede pasar. En el flujo normal del frontend no se usa: el JWT viaja
   * por la cookie HttpOnly.
   */
  token?: string;
  /**
   * Para subidas de archivos (FormData). Si `body` es FormData, no
   * setear Content-Type — el navegador agrega el boundary.
   */
  isFormData?: boolean;
  /** Cabeceras extra (p. ej. `Idempotency-Key` en la subida offline). */
  headers?: Record<string, string>;
}

function formatApiMessage(message: unknown): string {
  if (Array.isArray(message)) {
    return message.map(String).filter(Boolean).join('. ');
  }
  if (typeof message === 'string' && message.trim()) {
    return message;
  }
  return 'Error del servidor';
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: unknown,
    /** Cuerpo JSON de la respuesta de error (p. ej. `errores` por campo de un 422). */
    public cuerpo?: unknown,
  ) {
    super(formatApiMessage(message));
    this.name = 'ApiError';
  }
}

/** Mensaje legible para errores de API u otras excepciones en formularios. */
export function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    return err.message || fallback;
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return fallback;
}

/**
 * Rutas cuyo 401 NO es "el acceso caducó": credenciales malas en el login, un
 * refresh rechazado, etc. Ni se renueva la sesión ni se redirige al login.
 */
const RUTAS_SIN_REFRESCO = [
  '/auth/login',
  '/auth/refresh',
  '/auth/logout',
  '/auth/recuperar-contrasena',
  '/auth/restablecer-contrasena',
  '/auth/invitaciones/',
];

export async function apiFetch<T>(
  path: string,
  options: FetchOptions = {},
  /** Uso interno: ya se renovó la sesión una vez para esta petición. */
  reintento = false,
): Promise<T> {
  const { method = 'GET', body, token, isFormData, headers: extra } = options;

  // Espacio activo (owner en un demo): el backend aísla por este header.
  const headers: Record<string, string> = { ...headersPrograma(), ...extra };
  if (!isFormData) headers['Content-Type'] = 'application/json';
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const url = `${getApiUrl()}${path}`;

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers,
      credentials: 'include',
      body: isFormData ? (body as BodyInit) : body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(
      0,
      `No se pudo conectar con el API (${url}). Verifique que el backend esté en ejecución (puerto 3001) y reinicie el frontend si cambió .env.local.`,
    );
  }

  if (!res.ok) {
    const raw = await res.text().catch(() => '');
    let data: { message?: unknown } = {};
    if (raw) {
      try {
        data = JSON.parse(raw) as { message?: unknown };
      } catch {
        data = { message: raw.trim().slice(0, 200) || `Error del servidor (${res.status})` };
      }
    }
    if (res.status === 401) {
      // HU-19: el acceso dura minutos. Antes de dar la sesión por perdida se
      // renueva con el refresh token y se repite la petición UNA vez.
      if (!reintento && !RUTAS_SIN_REFRESCO.some((r) => path.startsWith(r))) {
        const r = await refrescarSesion();
        if (r === 'ok') return apiFetch<T>(path, options, true);
        // Sin red no se puede saber si la sesión sigue: no se manda al login.
        if (r === 'sin-red') {
          throw new ApiError(0, 'No se pudo renovar la sesión: sin conexión con el servidor.');
        }
      }
      if (!RUTAS_SIN_REFRESCO.some((r) => path.startsWith(r))) handleUnauthorized();
    }
    throw new ApiError(res.status, data?.message ?? `Error del servidor (${res.status})`, data);
  }

  if (res.status === 204) return undefined as T;
  if (options.responseType === 'blob') return res.blob() as Promise<T>;
  return res.json() as Promise<T>;
}

// Sesión inválida/vencida → limpiar UI y mandar a login.
function handleUnauthorized() {
  if (typeof window === 'undefined') return;
  if (window.location.pathname === '/login') return;
  try {
    // Solo metadata UI — el token (cookie) lo limpia el backend al expirar.
    localStorage.removeItem('sigma_user');
    localStorage.removeItem('sigma_permisos');
  } catch { /* storage no disponible */ }
  olvidarExpiracionAcceso();
  const next = encodeURIComponent(window.location.pathname + window.location.search);
  window.location.replace(`/login?next=${next}`);
}
