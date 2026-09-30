/**
 * Proxy (en Next 16 es el nuevo nombre de `middleware`, misma funcionalidad).
 *
 * Única responsabilidad por ahora: si no hay cookie de sesión, mandar a /login
 * antes de renderizar. Sustituye a la protección por página con localStorage,
 * que no impedía entrar por URL.
 *
 * Es una comprobación OPTIMISTA, no una autorización: aquí solo se mira que la
 * cookie EXISTA, no que su JWT sea válido — verificarlo exigiría el secreto en
 * el edge. La autorización real la siguen haciendo los guards del backend
 * (`JwtAuthGuard` global), y una cookie caducada acaba en el 401 que `apiFetch`
 * convierte en redirección a /login. Lo que esto evita es que una ruta se
 * renderice entera para alguien sin sesión.
 *
 * El gating por módulo activo NO va aquí todavía: llega en la Fase 3, cuando
 * exista `programa_modulos`.
 */
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/** Cookie HttpOnly que emite POST /auth/login (backend: `TOKEN_COOKIE`). */
const COOKIE_SESION = 'sigma_token';

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (request.cookies.has(COOKIE_SESION)) return NextResponse.next();

  // Sin sesión: a /login, recordando a dónde quería ir para volver después.
  // Mismo parámetro `next` que usa handleUnauthorized() en lib/api.ts.
  const destino = request.nextUrl.clone();
  destino.pathname = '/login';
  destino.search = '';
  destino.searchParams.set('next', pathname + search);
  return NextResponse.redirect(destino);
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
