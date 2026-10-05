const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export const MONITORISTAS_PREDEFINIDOS = [
  { nombre: 'Israel Curipuri', archivo: 'Israel Curipuri.jpeg', nombres: 'Israel', apellidos: 'Curipuri' },
  { nombre: 'Jim Rodriguez', archivo: 'Jim Rodriguez.jpeg', nombres: 'Jim', apellidos: 'Rodriguez' },
  { nombre: 'Vladimir Puma', archivo: 'Vladimir Puma.jpeg', nombres: 'Vladimir', apellidos: 'Puma' },
] as const;

/** Convierte un nombre en sus palabras normalizadas (sin tildes, mayúsculas,
 *  comas ni espacios duplicados). Espejo de _tokenizarNombrePersona en el
 *  backend. Comparar por palabras completas evita que "Vladimir" empate con
 *  un "Vladimir" distinto sin apellido en común, pero sigue reconociendo a la
 *  misma persona aunque el registro de personal tenga un apellido de más
 *  (p. ej. "Puma" vs "Puma Sandoval"). */
function tokenizarNombrePersona(s: string): string[] {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/,/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

export function buscarMonitoristaPredefinido(
  nombreCompleto: string,
): (typeof MONITORISTAS_PREDEFINIDOS)[number] | undefined {
  const tokensReal = new Set(tokenizarNombrePersona(nombreCompleto));
  return MONITORISTAS_PREDEFINIDOS.find((m) => {
    const tokensPredefinido = tokenizarNombrePersona(`${m.nombres} ${m.apellidos}`);
    return tokensPredefinido.every((t) => tokensReal.has(t));
  });
}

const CACHE_KEY = 'firmas_monitoristas_cache_v1';

function leerCache(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(window.localStorage.getItem(CACHE_KEY) ?? '{}');
  } catch {
    return {};
  }
}

function guardarEnCache(archivo: string, base64: string): void {
  if (typeof window === 'undefined') return;
  try {
    const cache = leerCache();
    cache[archivo] = base64;
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* localStorage lleno o no disponible: la firma simplemente no quedará cacheada para uso offline */
  }
}

/** Descarga (si hace falta) y cachea localmente las firmas predefinidas de monitoristas,
 *  para que sigan disponibles aunque luego se pierda la conexión en campo. */
export async function precachearFirmasMonitoristas(): Promise<void> {
  for (const m of MONITORISTAS_PREDEFINIDOS) {
    // Sin conexión todavía: devuelve null y se reintentará la próxima llamada.
    await cargarFirmaMonitoristaPredefinido(m.archivo);
  }
}

/** Descarga una imagen de firma como data URL y la cachea bajo `clave`. Usa la
 *  caché local primero, así la firma sigue disponible sin conexión en campo. */
async function descargarFirmaComoDataUrl(url: string, clave: string): Promise<string | null> {
  const cache = leerCache();
  if (cache[clave]) return cache[clave];
  try {
    const resp = await fetch(url, { credentials: 'include' });
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = reader.result as string;
        guardarEnCache(clave, result);
        resolve(result);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** Carga la firma predefinida de un monitorista (imagen versionada en el servidor). */
export async function cargarFirmaMonitoristaPredefinido(archivo: string): Promise<string | null> {
  return descargarFirmaComoDataUrl(
    `${API_URL}/uploads/firmas_monitoristas/${encodeURIComponent(archivo)}`,
    archivo,
  );
}

/**
 * Carga la firma propia que el usuario registró desde el panel de firmas
 * (`/auth/me/firma` → `usuarios.firma_imagen_url`). Recibe la ruta relativa que
 * devuelve el backend, p. ej. `/uploads/firmas-usuarios/<usuarioId>.jpg`.
 */
export async function cargarFirmaPropiaUsuario(ruta: string): Promise<string | null> {
  const url = ruta.startsWith('http') ? ruta : `${API_URL}${ruta}`;
  return descargarFirmaComoDataUrl(url, ruta);
}

/** Invalida la copia cacheada de una firma propia tras reemplazarla. */
export function olvidarFirmaCacheada(clave: string): void {
  if (typeof window === 'undefined') return;
  try {
    const cache = leerCache();
    delete cache[clave];
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* localStorage no disponible: la próxima carga simplemente vuelve a bajarla */
  }
}
