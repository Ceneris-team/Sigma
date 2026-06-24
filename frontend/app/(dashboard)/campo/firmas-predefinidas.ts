const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export const MONITORISTAS_PREDEFINIDOS = [
  { nombre: 'Israel Curipuri', archivo: 'Israel Curipuri.jpeg', nombres: 'Israel', apellidos: 'Curipuri' },
  { nombre: 'Jim Rodriguez', archivo: 'Jim Rodriguez.jpeg', nombres: 'Jim', apellidos: 'Rodriguez' },
  { nombre: 'Vladimir Puma', archivo: 'Vladimir Puma.jpeg', nombres: 'Vladimir', apellidos: 'Puma' },
] as const;

export function buscarMonitoristaPredefinido(
  nombreCompleto: string,
): (typeof MONITORISTAS_PREDEFINIDOS)[number] | undefined {
  const norm = nombreCompleto.toLowerCase().trim();
  return MONITORISTAS_PREDEFINIDOS.find((m) => {
    const variantes = [
      m.nombre.toLowerCase(),
      `${m.apellidos}, ${m.nombres}`.toLowerCase(),
      `${m.apellidos} ${m.nombres}`.toLowerCase(),
    ];
    return variantes.some((v) => norm.includes(v) || v.includes(norm));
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
  const cache = leerCache();
  for (const m of MONITORISTAS_PREDEFINIDOS) {
    if (cache[m.archivo]) continue;
    try {
      const resp = await fetch(`${API_URL}/uploads/firmas_monitoristas/${encodeURIComponent(m.archivo)}`);
      if (!resp.ok) continue;
      const blob = await resp.blob();
      const base64 = await new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
      if (base64) guardarEnCache(m.archivo, base64);
    } catch {
      /* sin conexión todavía: se reintentará la próxima vez que se llame a esta función */
    }
  }
}

/** Carga la firma predefinida de un monitorista. Usa la caché local primero (funciona offline);
 *  si no está cacheada, intenta descargarla (requiere conexión) y la cachea para la próxima vez. */
export async function cargarFirmaMonitoristaPredefinido(archivo: string): Promise<string | null> {
  const cache = leerCache();
  if (cache[archivo]) return cache[archivo];
  try {
    const url = `${API_URL}/uploads/firmas_monitoristas/${encodeURIComponent(archivo)}`;
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = reader.result as string;
        guardarEnCache(archivo, result);
        resolve(result);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}
