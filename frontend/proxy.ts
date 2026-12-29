/**
 * Proxy (en Next 16 es el nuevo nombre de `middleware`, misma funcionalidad).
 *
 * 0. Acceso caducado con refresh token (HU-19) → se renueva aquí y se repite
 *    la navegación con las cookies nuevas. Refresh rechazado → /login.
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
 * 3. Gating por módulo (Fase 3, tarea 4; HT-03): la ruta de un módulo APAGADO
 *    en el espacio de la URL, u OCULTO para el rol de quien llama, responde
 *    404. Qué ruta es de qué módulo lo dice lib/modulos-rutas (la misma
 *    definición del menú); qué módulos puede abrir, el backend (los `modulos`
 *    de GET /configuracion-espacio/:codigo/navegacion, los mismos del menú),
 *    cacheado aquí por espacio y usuario. Gases consulta el estado vigente
 *    en cada navegación y responde 503 si no puede comprobarlo. Para los
 *    demás módulos, si el backend no contesta, manda ModuloActivoGuard.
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
import { paginaError } from './lib/pagina-error';
import { rutaEspacio, rutaLegada, separarRutaEspacio } from './lib/rutas-espacio';

/** Cookie HttpOnly que emite POST /auth/login (backend: `TOKEN_COOKIE`). */
const COOKIE_SESION = 'sigma_token';
/** Refresh token rotativo de HU-19 (backend: `REFRESH_COOKIE`). */
const COOKIE_REFRESH = 'sigma_refresh';
/** Marca de 10 s: ya se renovó en esta navegación (evita un bucle de redirecciones). */
const COOKIE_RENOVADO = 'sigma_renovado';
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

/** Por espacio y usuario (`CODIGO|sub`): lo visible depende del rol, y de un híbrido vigente. */
const cacheVisibles = new Map<string, { visibles: string[]; en: number }>();

interface PayloadSesion {
  sub?: string;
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

/**
 * Módulos que quien llama puede abrir en el espacio: encendidos en el
 * programa Y visibles para su rol (HT-03), los mismos que pinta su menú. El
 * owner recibe todos los encendidos.
 */
async function modulosVisibles(
  codigo: string, token: string, sub: string, usarCache: boolean,
): Promise<string[] | null> {
  const clave = `${codigo}|${sub}`;
  const guardado = usarCache ? cacheVisibles.get(clave) : undefined;
  if (guardado && Date.now() - guardado.en < CACHE_MS) return guardado.visibles;
  try {
    const res = await fetch(`${BACKEND}/configuracion-espacio/${encodeURIComponent(codigo)}/navegacion`, {
      headers: { Cookie: `${COOKIE_SESION}=${token}`, 'X-Programa': codigo },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const { codigo: codigoRespuesta, modulos, modulosActivos } = (await res.json()) as {
      codigo?: string;
      modulos?: { clave: string }[];
      modulosActivos?: string[];
    };
    if (!Array.isArray(modulos)) return null;
    if (codigoRespuesta !== undefined && codigoRespuesta !== codigo.toUpperCase()) return null;
    const visibles = modulos.map((m) => m.clave);
    if (modulosActivos !== undefined && !Array.isArray(modulosActivos)) return null;
    const autorizados = modulosActivos === undefined
      ? visibles
      : visibles.filter((m) => modulosActivos.includes(m));
    if (usarCache) {
      if (cacheVisibles.size > 500) cacheVisibles.clear();
      cacheVisibles.set(clave, { visibles: autorizados, en: Date.now() });
    }
    return autorizados;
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

/** ¿El JWT de acceso sigue vigente (con 5 s de margen)? Sin `exp` legible, se da por bueno. */
function accesoVigente(token: string | undefined): boolean {
  if (!token) return false;
  const exp = (decodificarJwt(token) as { exp?: number } | null)?.exp;
  return typeof exp !== 'number' || exp * 1000 > Date.now() + 5_000;
}

/**
 * Renueva el acceso en el servidor (HU-19) y repite la navegación con las
 * cookies nuevas. Sin esto, abrir una página con el acceso caducado
 * mandaría al login aunque la sesión siga viva, o serviría la página con un
 * token que el backend ya no acepta.
 *
 * `null`: el backend no contestó (se sigue como antes, fallando abierto).
 */
async function renovarAcceso(
  request: NextRequest,
  refresh: string,
): Promise<NextResponse | 'rechazado' | null> {
  let res: Response;
  try {
    res = await fetch(`${BACKEND}/auth/refresh`, {
      method: 'POST',
      headers: {
        Cookie: `${COOKIE_REFRESH}=${refresh}`,
        'User-Agent': request.headers.get('user-agent') ?? '',
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });
  } catch {
    return null;
  }
  if (res.status >= 500) return null;
  if (!res.ok) return 'rechazado';

  const repetir = redirigir(request, request.nextUrl.toString());
  // Corta el bucle si el navegador no guarda las cookies (p. ej. Secure sobre http://).
  // Va ANTES que las del backend: `cookies.set` reescribe toda la cabecera
  // Set-Cookie y borraría las que se hubieran añadido a mano.
  repetir.cookies.set(COOKIE_RENOVADO, '1', { maxAge: 10, path: '/', httpOnly: true, sameSite: 'lax' });
  for (const cookie of res.headers.getSetCookie()) repetir.headers.append('Set-Cookie', cookie);
  return repetir;
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // HU-57: la presentación es pública; las rutas del software conservan su sesión.
  if (pathname === '/' || /^\/verificar-documento\/[A-Za-z0-9_-]{43}\/?$/.test(pathname)) {
    return NextResponse.next();
  }
  let token = request.cookies.get(COOKIE_SESION)?.value;
  const refresh = request.cookies.get(COOKIE_REFRESH)?.value;

  if (
    !accesoVigente(token) &&
    refresh &&
    request.method === 'GET' &&
    !request.cookies.get(COOKIE_RENOVADO)
  ) {
    const renovado = await renovarAcceso(request, refresh);
    if (renovado === 'rechazado') {
      // Sesión cerrada en otro dispositivo o vencida: al login, sin cookies viejas.
      token = undefined;
      const destino = request.nextUrl.clone();
      destino.pathname = '/login';
      destino.search = '';
      destino.searchParams.set('next', pathname + search);
      const res = redirigir(request, destino.toString());
      res.cookies.delete(COOKIE_SESION);
      res.cookies.delete(COOKIE_REFRESH);
      return res;
    }
    if (renovado) return renovado;
  }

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
    if (codigo) {
      for (const clave of cacheVisibles.keys()) if (clave.startsWith(`${codigo}|`)) cacheVisibles.delete(clave);
    } else cacheVisibles.clear();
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

  const payload = decodificarJwt(token);
  const esGases = modulo === 'analisis_datos';
  const visibles = await modulosVisibles(espacio.codigo, token, payload?.sub ?? token, !esGases);
  // Gases requiere una comprobación positiva antes de abrir la página.
  if (!visibles && esGases) {
    // OBS-53: la misma respuesta, ahora con el aspecto de SIGMA y salidas.
    const html = paginaError({
      codigo: 503,
      titulo: 'No se pudo comprobar el acceso',
      mensaje: 'No pudimos confirmar que este módulo esté habilitado en el espacio. Intenta nuevamente en unos segundos.',
      acciones: [
        { texto: 'Reintentar', href: pathname + search, principal: true },
        { texto: 'Volver al inicio', href: rutaEspacio(espacio.codigo) },
      ],
    });
    return new NextResponse(html, {
      status: 503,
      headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/html; charset=utf-8' },
    });
  }
  if (!visibles || visibles.includes(modulo)) return NextResponse.next();

  // El inicio histórico del monitorista apunta a Campo. Usar solo módulos
  // visibles para la sesión, sin convertir enlaces profundos en redirecciones.
  if (payload?.rolNombre === 'monitorista' && espacio.resto === '/campo') {
    const destino = visibles.includes('analisis_datos') ? '/analisis-datos'
      : visibles.includes('equipos') ? '/equipos'
      : visibles.includes('informes') ? '/informes' : null;
    if (destino) return redirigir(request, rutaEspacio(espacio.codigo, destino));
  }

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
