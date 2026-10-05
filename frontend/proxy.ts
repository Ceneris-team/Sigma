/**
 * Proxy (en Next 16 es el nuevo nombre de `middleware`, misma funcionalidad).
 *
 * 1. Sin cookie de sesión → /login, antes de renderizar. Es una comprobación
 *    OPTIMISTA, no una autorización: solo se mira que la cookie EXISTA, no
 *    que su JWT sea válido. La autorización real la hacen los guards del
 *    backend, y una cookie caducada acaba en el 401 que `apiFetch` convierte
 *    en redirección a /login.
 *
 * 2. Gating por módulo (Fase 3, tarea 4): la ruta de un módulo APAGADO en el
 *    programa de la sesión responde 404, también al entrar por URL. Qué ruta
 *    es de qué módulo lo dice lib/modulos-rutas (la misma definición del
 *    menú); qué módulos están encendidos, el backend
 *    (GET /configuracion-espacio/:codigo/navegacion), cacheado aquí unos
 *    segundos por programa.
 *
 *    Programa de la sesión: el del JWT; para el owner, el que tiene abierto
 *    (cookie `sigma_programa`, que escribe lib/programa-activo). El JWT se
 *    DECODIFICA sin verificar: solo decide qué pantalla se sirve, y todo lo
 *    que esa pantalla pide al API lo vuelve a comprobar el backend
 *    (ModuloActivoGuard), así que falsificarlo no da acceso a ningún dato.
 *
 *    Falla ABIERTO: si no se sabe el programa o el backend no contesta, se
 *    sirve la página y manda la capa del API. Un proxy que tumba la web
 *    entera cuando el backend parpadea es peor que una pantalla vacía.
 */
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { moduloDeRuta } from './lib/modulos-rutas';

/** Cookie HttpOnly que emite POST /auth/login (backend: `TOKEN_COOKIE`). */
const COOKIE_SESION = 'sigma_token';
/** Espacio abierto por el owner (lib/programa-activo: COOKIE_PROGRAMA). */
const COOKIE_PROGRAMA = 'sigma_programa';
const ROL_OWNER = 'owner';

const BACKEND = process.env.BACKEND_INTERNAL_URL ?? 'http://127.0.0.1:3001';
/** Revalidación corta: apagar un módulo se nota aquí como mucho en este tiempo. */
const CACHE_MS = 15_000;
const TIMEOUT_MS = 2_000;

const cacheActivos = new Map<string, { activos: string[]; en: number }>();

interface PayloadSesion {
  rolNombre?: string;
  programaCodigo?: string | null;
}

function decodificarJwt(token: string): PayloadSesion | null {
  try {
    const parte = token.split('.')[1];
    if (!parte) return null;
    const base64 = parte.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '='))) as PayloadSesion;
  } catch {
    return null;
  }
}

function programaDeSesion(request: NextRequest, token: string): string | null {
  const payload = decodificarJwt(token);
  if (!payload) return null;
  const abierto = request.cookies.get(COOKIE_PROGRAMA)?.value || null;
  // El owner sin espacio abierto (o con una sesión anterior a la cookie): no se gatea.
  if (payload.rolNombre === ROL_OWNER) return abierto;
  return payload.programaCodigo ?? null;
}

async function modulosActivos(codigo: string, token: string): Promise<string[] | null> {
  const guardado = cacheActivos.get(codigo);
  if (guardado && Date.now() - guardado.en < CACHE_MS) return guardado.activos;
  try {
    const res = await fetch(`${BACKEND}/configuracion-espacio/${encodeURIComponent(codigo)}/navegacion`, {
      headers: { Cookie: `${COOKIE_SESION}=${token}`, 'X-Programa': codigo },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const { modulosActivos: activos } = (await res.json()) as { modulosActivos?: string[] };
    if (!Array.isArray(activos)) return null;
    cacheActivos.set(codigo, { activos, en: Date.now() });
    return activos;
  } catch {
    return null;
  }
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const token = request.cookies.get(COOKIE_SESION)?.value;

  if (!token) {
    // Sin sesión: a /login, recordando a dónde quería ir para volver después.
    // Mismo parámetro `next` que usa handleUnauthorized() en lib/api.ts.
    const destino = request.nextUrl.clone();
    destino.pathname = '/login';
    destino.search = '';
    destino.searchParams.set('next', pathname + search);
    return NextResponse.redirect(destino);
  }

  const modulo = moduloDeRuta(pathname);
  // `inicio` es core: ningún programa lo puede apagar.
  if (!modulo || modulo === 'inicio') return NextResponse.next();

  const codigo = programaDeSesion(request, token);
  if (!codigo) return NextResponse.next();

  const activos = await modulosActivos(codigo, token);
  if (!activos || activos.includes(modulo)) return NextResponse.next();

  // Una ruta que no existe: Next sirve su página 404 con estado 404.
  const noEncontrado = request.nextUrl.clone();
  noEncontrado.pathname = '/_modulo-no-disponible';
  noEncontrado.search = '';
  return NextResponse.rewrite(noEncontrado);
}

export const config = {
  /*
   * Todo salvo:
   *   login      la propia pantalla de acceso (o sería un bucle)
   *   _next      bundles y assets generados por Next
   *   api        el rewrite al backend, que ya se protege con su propio guard
   *   uploads    firmas y fotos servidas por el backend
   *   *.*        archivos estáticos de public/ (favicon.ico, imágenes, svg…)
   */
  matcher: ['/((?!login|_next|api|uploads|.*\\.).*)'],
};
