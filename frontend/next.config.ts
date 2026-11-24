import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import path from "path";

const backendInternal =
  process.env.BACKEND_INTERNAL_URL ?? "http://127.0.0.1:3001";

/**
 * NEXT_PUBLIC_* se incrusta en el bundle al compilar, no se lee en runtime. Una
 * URL absoluta aquí ata el frontend al origen que tuviera la máquina que hizo el
 * build: si después se entra por otro dominio, las llamadas salen cross-site (la
 * cookie de sesión es SameSite=Lax y no viaja) o las bloquea el navegador por
 * mixed content si la página es https y la URL http. En ambos casos el login
 * responde 200 y aun así el usuario ve "Correo o contraseña incorrectos".
 *
 * Dejarla vacía es lo correcto: getApiUrl() cae en "/api", que siempre apunta al
 * mismo origen desde el que se sirvió la página. Si algún día el frontend y el
 * API viven en dominios distintos de verdad, definir ALLOW_ABSOLUTE_API_URL=true
 * y configurar CORS con credenciales + cookie SameSite=None en el backend.
 *
 * Solo se comprueba al compilar: en `next start` el valor ya viajó dentro del
 * bundle y la variable de entorno no dice nada sobre lo que se sirve.
 */
function verificarApiUrlRelativa() {
  const publicApiUrl = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (!publicApiUrl || !/^https?:\/\//i.test(publicApiUrl)) return;
  if (process.env.ALLOW_ABSOLUTE_API_URL === "true") return;

  throw new Error(
    `NEXT_PUBLIC_API_URL="${publicApiUrl}" es una URL absoluta y quedaría incrustada en el build.\n` +
      `Usa "/api" (o deja la variable sin definir) para que el frontend hable siempre con su propio origen.\n` +
      `Revisa .env.local — tiene prioridad sobre .env.production.\n` +
      `Si el despliegue cross-origin es intencional: ALLOW_ABSOLUTE_API_URL=true`,
  );
}

const nextConfig: NextConfig = {
  // Las pruebas de navegador usan su propia compilación, sin ocupar la del desarrollador.
  distDir: process.env.SIGMA_NEXT_DIST_DIR ?? '.next',
  // HT-30: el contenedor transporta solo el servidor y dependencias trazadas.
  output: process.env.BUILD_STANDALONE === "true" ? "standalone" : undefined,
  // HU-27: el Service Worker (public/sw.js) nunca debe quedar en caché HTTP, o
  // un cambio tardaría en llegar a los dispositivos de campo.
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${backendInternal}/:path*`,
      },
    ];
  },
  // Evita que Next.js/Turbopack procese el barrel completo de 12K íconos
  experimental: {
    agentUpgrade: "security",
    optimizePackageImports: ["@tabler/icons-react"],
    // Next 16.2 activa por defecto el caché persistente de Turbopack en dev.
    // Al restaurarlo en un segundo arranque, todas las rutas dinámicas
    // ([id]) responden 404 hasta borrar .next/dev a mano. Desactivado.
    turbopackFileSystemCacheForDev: false,
    // El rewrite de /api corta a los 30 s por defecto y responde un 500
    // "Internal Server Error". El asistente de IA puede tardar hasta ~45 s
    // (PLAZO_IA_MS en el backend) antes de caer a reglas.
    proxyTimeout: 90_000,
  },
  turbopack: {
    root: path.resolve(__dirname),
    ignoreIssue: [
      {
        path: "**/postcss.config.mjs",
      },
    ],
  },
};

export default (phase: string): NextConfig => {
  if (phase === PHASE_PRODUCTION_BUILD) verificarApiUrlRelativa();
  return nextConfig;
};
