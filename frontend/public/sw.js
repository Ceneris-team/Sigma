/*
 * HU-27 — Service Worker de SIGMA: que la app vuelva a abrir SIN conexión.
 *
 * Sin esto, si el monitorista cerraba la pestaña o recargaba en campo, la
 * página no cargaba: las fichas seguían guardadas en el dispositivo, pero no
 * había forma de verlas ni de seguir capturando.
 *
 * Qué guarda (solo GET del mismo origen):
 *  - /_next/static/* y archivos estáticos: "primero caché" (llevan hash en el
 *    nombre: una versión nueva es otro archivo).
 *  - Páginas (HTML): "primero red"; si no hay red, la última copia guardada.
 *    Se guardan al visitarlas con conexión y, además, la app pide guardar las
 *    pantallas de campo que el usuario abre (mensaje `cachear`), porque la
 *    navegación interna de Next no descarga HTML.
 *
 * Qué NO guarda: /uploads/* (archivos privados), /api/* (los datos los maneja la app con su propio almacén
 * cifrado), peticiones RSC de Next (si fallan, Next recarga la página entera y
 * esa sí sale del caché) ni nada de otro origen.
 *
 * Al cerrar sesión la app manda `limpiar` y se borran las páginas guardadas.
 * Para invalidar todo tras un cambio de este archivo, subir VERSION.
 */
const VERSION = 'sigma-sw-v2-uploads';
const CACHE_PAGINAS = `${VERSION}-paginas`;
const CACHE_ESTATICOS = `${VERSION}-estaticos`;
const MAX_PAGINAS = 80;

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const nombres = await caches.keys();
      await Promise.all(
        nombres.filter((n) => n.startsWith('sigma-sw-') && !n.startsWith(VERSION)).map((n) => caches.delete(n)),
      );
      await self.clients.claim();
    })(),
  );
});

function esEstatico(url) {
  return (
    url.pathname.startsWith('/_next/static/') ||
    /\.(?:js|css|woff2?|ttf|png|jpe?g|svg|webp|ico)$/i.test(url.pathname)
  );
}

// HT-11: las firmas y sustentos siempre pasan por la autorización del servidor,
// incluso al abrir su URL directamente o recibir un mensaje de precarga.
function esRutaPrivada(url) {
  let ruta;
  try { ruta = decodeURIComponent(url.pathname); } catch { return true; }
  return ruta === '/uploads' || ruta.startsWith('/uploads/') ||
    ruta === '/api' || ruta.startsWith('/api/');
}

function esRsc(request, url) {
  return request.headers.get('RSC') === '1' || url.searchParams.has('_rsc');
}

/** Solo respuestas completas, del mismo origen y sin redirección (una
 *  redirección al login no debe quedar guardada como la página pedida). */
function guardable(res) {
  return res && res.ok && res.status === 200 && res.type === 'basic' && !res.redirected;
}

async function recortar(cache, max) {
  const claves = await cache.keys();
  for (let i = 0; i < claves.length - max; i++) await cache.delete(claves[i]);
}

async function guardarPagina(request, res) {
  const cache = await caches.open(CACHE_PAGINAS);
  await cache.put(request, res);
  await recortar(cache, MAX_PAGINAS);
}

async function paginaDesdeRed(request) {
  try {
    const res = await fetch(request);
    if (guardable(res)) await guardarPagina(request, res.clone());
    return res;
  } catch {
    const cache = await caches.open(CACHE_PAGINAS);
    const exacta = await cache.match(request);
    if (exacta) return exacta;
    // Misma pantalla con otros parámetros (?proyecto_id=…): sirve igual, la
    // página lee los parámetros de la URL al montarse.
    const parecida = await cache.match(request, { ignoreSearch: true });
    if (parecida) return parecida;
    return new Response(
      '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<title>Sin conexión | SIGMA</title><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:1rem;text-align:center;color:#0B2341">' +
        '<h1 style="font-size:1.25rem">Sin conexión</h1>' +
        '<p>Esta pantalla no se abrió antes con conexión en este dispositivo, así que no está disponible sin internet.</p>' +
        '<p>Las fichas que guardó sin conexión <strong>siguen guardadas</strong>. Vuelva atrás o abra el módulo de campo.</p>' +
        '<p><button onclick="history.back()" style="padding:.6rem 1.2rem;border-radius:.6rem;border:1px solid #185FA5;background:#185FA5;color:#fff">Volver</button></p>' +
        '</body></html>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
    );
  }
}

async function estaticoDesdeCache(request) {
  const cache = await caches.open(CACHE_ESTATICOS);
  const guardado = await cache.match(request);
  if (guardado) return guardado;
  const res = await fetch(request);
  if (guardable(res)) await cache.put(request, res.clone());
  return res;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (esRutaPrivada(url) || url.pathname === '/sw.js') return;
  if (url.pathname.startsWith('/_next/webpack-hmr') || request.headers.has('range')) return;
  if (esRsc(request, url)) return;

  if (request.mode === 'navigate') {
    event.respondWith(paginaDesdeRed(request));
    return;
  }
  if (esEstatico(url)) {
    event.respondWith(estaticoDesdeCache(request));
  }
});

self.addEventListener('message', (event) => {
  const datos = event.data || {};
  if (datos.tipo === 'cachear' && typeof datos.url === 'string') {
    event.waitUntil(
      (async () => {
        const url = new URL(datos.url, self.location.origin);
        if (url.origin !== self.location.origin || esRutaPrivada(url)) return;
        try {
          const res = await fetch(url.href, { credentials: 'include', headers: { Accept: 'text/html' } });
          if (guardable(res)) await guardarPagina(new Request(url.href), res);
        } catch {
          /* sin red: se intentará en la próxima visita */
        }
      })(),
    );
  }
  if (datos.tipo === 'limpiar') {
    event.waitUntil(caches.delete(CACHE_PAGINAS));
  }
});
