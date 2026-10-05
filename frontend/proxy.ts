/**
 * Proxy (en Next 16 es el nuevo nombre de `middleware`, misma funcionalidad).
 *
 * 1. Sin cookie de sesión → /login?next=<destino>, antes de renderizar. Es una
 *    comprobación OPTIMISTA, no una autorización: solo se mira que la cookie
 *    EXISTA, no que su JWT sea válido. La autorización real la hacen los
 *    guards del backend, y una cookie caducada acaba en el 401 que `apiFetch`
 *    convierte en redirección a /login.
 *
 * 2. URLs de antes de la Fase 3 (/inicio*, el dashboard viejo, /campo…,
 *    /espacios/<slug>/<sección>) → su sitio bajo /espacios/[codigo]/… (ver
 *    lib/rutas-espacio). El código lo pone el programa de la SESIÓN, así que
 *    la redirección depende de quién pregunta: 307 con `no-store`, nunca un
 *    301. Un 301 lo cachea el navegador por URL, sin saber de sesiones, y el
 *    siguiente usuario de ese equipo aterrizaría en el proyecto del anterior.
 *
 * 3. Gating por módulo (Fase 3, tarea 4): la ruta de un módulo APAGADO en el
 *    espacio de la URL responde 404. Qué ruta es de qué módulo lo dice
 *    lib/modulos-rutas (la misma definición del menú); qué módulos están
 *    encendidos, el backend (GET /configuracion-espacio/:codigo/navegacion),
 *    cacheado aquí por programa. Falla ABIERTO: si el backend no contesta se
 *    sirve la página y manda la capa del API (ModuloActivoGuard). Un proxy que
 *    tumba la web entera cuando el backend parpadea es peor que una pantalla
 *    vacía.
 *
 * 4. POST /_sigma/navegacion/invalidar?codigo=X: olvida lo cacheado de ese
 *    programa. Lo llama el panel justo después de encender o apagar módulos
 *    (modules/espacios/hooks), para que el owner no vea un 404 en el módulo
 *    que acaba de encender. Sin `codigo`, olvida todo. No necesita más
 *    autorización que la sesión: lo peor que puede provocar es que la
 *    siguiente petición vuelva a preguntar al backend.
 */
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { moduloDeRuta } from './lib/modulos-rutas';
import { rutaEspacio, rutaLegada, separarRutaEspacio } from './lib/rutas-espacio';

/** Cookie HttpOnly que emite POST /auth/login (backend: `TOKEN_COOKIE`). */
const COOKIE_SESION = 'sigma_token';
/** Espacio abierto por el owner (lib/programa-activo: COOKIE_PROGRAMA). */
const COOKIE_PROGRAMA = 'sigma_programa';
const ROL_OWNER = 'owner';
const RUTA_INVALIDAR = '/_sigma/navegacion/invalidar';

const BACKEND = process.env.BACKEND_INTERNAL_URL ?? 'http://127.0.0.1:3001';
/**
 * Red de seguridad, no el mecanismo: un cambio del panel ya invalida al
 * momento (punto 4). Esto solo cubre lo que no pase por él —otra instancia
 * del frontend, un cambio hecho directo en la BD— y es lo que tarda en notarse.
 */
const CACHE_MS = 5_000;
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

/** Programa de la sesión: el del JWT; para el owner, el que tiene abierto. */
function programaDeSesion(request: NextRequest, payload: PayloadSesion | null): string | null {
  if (!payload) return null;
  if (payload.rolNombre === ROL_OWNER) return request.cookies.get(COOKIE_PROGRAMA)?.value || null;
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

/** Redirección que depende de la sesión: temporal y sin caché. */
function redirigir(request: NextRequest, destino: string): NextResponse {
  const res = NextResponse.redirect(new URL(destino, request.url), 307);
  res.headers.set('Cache-Control', 'no-store');
  return res;
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const token = request.cookies.get(COOKIE_SESION)?.value;

  if (!token) {
    // Sin sesión: a /login, recordando a dónde quería ir para volver después
    // (mismo parámetro `next` que usa handleUnauthorized() en lib/api.ts). Si
    // era una URL vieja, tras el login vuelve a pasar por aquí y se redirige.
    const destino = request.nextUrl.clone();
    destino.pathname = '/login';
    destino.search = '';
    destino.searchParams.set('next', pathname + search);
    return redirigir(request, destino.toString());
  }

  if (pathname === RUTA_INVALIDAR) {
    if (request.method !== 'POST') return new NextResponse(null, { status: 405 });
    const codigo = request.nextUrl.searchParams.get('codigo');
    if (codigo) cacheActivos.delete(codigo);
    else cacheActivos.clear();
    return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  }

  const legada = rutaLegada(pathname, search);
  if (legada) {
    if (legada.tipo === 'absoluta') return redirigir(request, legada.url);
    const payload = decodificarJwt(token);
    const codigo = programaDeSesion(request, payload);
    if (codigo) return redirigir(request, rutaEspacio(codigo, legada.ruta));
    // El owner sin espacio abierto elige uno; cualquier otro sin programa no tiene a dónde ir.
    if (payload?.rolNombre === ROL_OWNER) return redirigir(request, '/seleccionar-espacio');
    return NextResponse.next();
  }

  const espacio = separarRutaEspacio(pathname);
  if (!espacio) return NextResponse.next();
  if (espacio.resto === '/') return redirigir(request, rutaEspacio(espacio.codigo) + search);

  const modulo = moduloDeRuta(pathname);
  // `inicio` es core: ningún programa lo puede apagar. Del panel (admin/) solo
  // las secciones de SECCIONES_PANEL_DE_MODULO son de un módulo.
  if (!modulo || modulo === 'inicio') return NextResponse.next();

  const activos = await modulosActivos(espacio.codigo, token);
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
