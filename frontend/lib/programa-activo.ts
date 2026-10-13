// Espacio/programa activo en el navegador.
//
// El backend aísla los entornos DEMO por petición (ver
// backend/src/common/programa-contexto.ts): un usuario con programa propio
// va siempre a su isla; el owner (sin programa) indica con el header
// `X-Programa` qué espacio tiene abierto. Aquí se guarda ese código al entrar
// a un espacio y se añade a TODAS las peticiones al API, tanto las de
// `apiFetch` como los `fetch()` crudos que aún quedan repartidos por el
// código, vía un interceptor de `window.fetch`.
import { getApiUrl } from './api-url';

export const HEADER_PROGRAMA = 'X-Programa';
const STORAGE_KEY = 'sigma:programa-activo';

export interface ProgramaActivo {
  codigo: string;
  nombre: string;
  esDemo: boolean;
  /** Código del programa real que el demo replica; null si no es demo. */
  plantillaCodigo: string | null;
}

export function getProgramaActivo(): ProgramaActivo | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ProgramaActivo) : null;
  } catch {
    return null;
  }
}

/**
 * Copia del código activo en una cookie para el proxy (proxy.ts), que corre
 * en el servidor y no ve el localStorage: con ella sabe en qué espacio está
 * el owner y da 404 en la ruta de un módulo apagado. No es una credencial —
 * el backend sigue decidiendo por el JWT— solo dice qué espacio está abierto.
 */
export const COOKIE_PROGRAMA = 'sigma_programa';

function escribirCookiePrograma(codigo: string | null): void {
  try {
    document.cookie = codigo
      ? `${COOKIE_PROGRAMA}=${encodeURIComponent(codigo)}; path=/; SameSite=Lax`
      : `${COOKIE_PROGRAMA}=; path=/; SameSite=Lax; max-age=0`;
  } catch {
    /* sin document (SSR) */
  }
}

export function setProgramaActivo(programa: ProgramaActivo | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (programa) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(programa));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage no disponible */
  }
  escribirCookiePrograma(programa?.codigo ?? null);
}

/** Al cargar: alinea la cookie con lo que ya había en localStorage (sesiones abiertas antes de existir la cookie). */
export function sincronizarCookiePrograma(): void {
  if (typeof window === 'undefined') return;
  escribirCookiePrograma(getProgramaActivo()?.codigo ?? null);
}

/** Código con el que se comporta el espacio activo: un demo actúa como su plantilla. */
export function codigoPlantillaActivo(): string | null {
  const p = getProgramaActivo();
  if (!p) return null;
  return p.esDemo ? (p.plantillaCodigo ?? p.codigo) : p.codigo;
}

/**
 * Código del espacio activo, para los `?programa=` de la URL y los parámetros
 * de programa del API. Las pantallas acotan por el espacio en el que se está,
 * nunca por un código fijo. Los códigos solo llevan letras, números y guiones
 * (lo valida el backend al crearlos), así que van tal cual en una URL.
 *
 * Manda la URL (/espacios/[codigo]/…), no el localStorage: para quien no es
 * owner el espacio activo guardado no se actualiza al entrar a su espacio, y
 * un valor viejo hacía que una pantalla de Cerro Verde pidiera
 * `?programa=SM`. El backend ya no lo sirve (404), pero la pantalla se rompía.
 */
export function programaParam(): string {
  return codigoDeLaUrl() ?? getProgramaActivo()?.codigo ?? '';
}

/** Código del espacio de la URL actual, si la página está dentro de uno. */
function codigoDeLaUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const m = window.location.pathname.match(/^\/espacios\/([^/]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

/** Cabeceras a añadir a una petición al API según el espacio activo. */
export function headersPrograma(): Record<string, string> {
  const p = getProgramaActivo();
  return p ? { [HEADER_PROGRAMA]: p.codigo } : {};
}

/**
 * Bases posibles del API: la de `getApiUrl()` (`/api` por rewrite o
 * NEXT_PUBLIC_API_URL) y el `http://localhost:3001` que algunos módulos
 * (espacios, personal…) siguen usando como fallback cuando la variable no está.
 */
function basesDelApi(): string[] {
  const bases = new Set<string>();
  const configurada = getApiUrl();
  bases.add(configurada);
  if (configurada.startsWith('/') && typeof window !== 'undefined') {
    bases.add(`${window.location.origin}${configurada}`);
  }
  bases.add(process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/$/, '') || 'http://localhost:3001');
  return [...bases];
}

function esUrlDelApi(input: RequestInfo | URL): boolean {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  return basesDelApi().some((base) => url === base || url.startsWith(`${base}/`) || url.startsWith(`${base}?`));
}

let interceptorInstalado = false;

/**
 * Envuelve `window.fetch` para que toda petición al API lleve `X-Programa`.
 * Idempotente; se instala una vez desde el layout raíz (ProgramaActivoBoot).
 */
export function instalarInterceptorPrograma(): void {
  if (typeof window === 'undefined' || interceptorInstalado) return;
  interceptorInstalado = true;

  const original = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const activo = getProgramaActivo();
    if (!activo || !esUrlDelApi(input)) return original(input, init);

    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    if (!headers.has(HEADER_PROGRAMA)) headers.set(HEADER_PROGRAMA, activo.codigo);
    return original(input, { ...init, headers });
  };
}
