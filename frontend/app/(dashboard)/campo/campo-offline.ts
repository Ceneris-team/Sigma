const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export const CACHE_KEYS = {
  agentes: 'campo_cache_v1_agentes',
  proyectos: 'campo_cache_v1_proyectos',
  tiposEquipo: 'campo_cache_v1_tipos_equipo',
  equipos: 'campo_cache_v1_equipos',
  personal: 'campo_cache_v1_personal',
  pendientes: 'fichas_pendientes',
} as const;

export type PersonalCache = {
  id: string;
  dni: string;
  nombres: string;
  apellidos: string;
  cargo: string | null;
  nombreCompleto?: string;
  puestoReal?: string | null;
  area?: string | null;
  subArea?: string | null;
  proyecto?: string | null;
  proyectoId?: string | null;
  codigoEquipo?: string | null;
};

function readJson<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota / modo privado */
  }
}

export function readCatalogoCache<T>(key: string): T | null {
  return readJson<T>(key);
}

export function writeCatalogoCache<T>(key: string, value: T): void {
  writeJson(key, value);
}

export function cachePersonal(p: PersonalCache): void {
  const map = readJson<Record<string, PersonalCache>>(CACHE_KEYS.personal) ?? {};
  map[p.dni] = p;
  writeJson(CACHE_KEYS.personal, map);
}

export function getPersonalCached(dni: string): PersonalCache | null {
  const map = readJson<Record<string, PersonalCache>>(CACHE_KEYS.personal);
  return map?.[dni] ?? null;
}

export function getFichasPendientes(): Record<string, unknown>[] {
  return readJson<Record<string, unknown>[]>(CACHE_KEYS.pendientes) ?? [];
}

/** Solo envía datos de campo; nombre/puesto los resuelve el servidor por DNI al sincronizar. */
export function prepararFichasParaSync(
  fichas: Record<string, unknown>[],
): Record<string, unknown>[] {
  return fichas.map((ficha) => {
    const copia = { ...ficha };
    delete copia.nombreEvaluado;
    delete copia.puestoEvaluado;
    delete copia.personalId;
    return copia;
  });
}

export function guardarFichaPendiente(ficha: Record<string, unknown>): void {
  const pendientes = getFichasPendientes();
  pendientes.push(ficha);
  writeJson(CACHE_KEYS.pendientes, pendientes);
}

export function limpiarFichasPendientes(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(CACHE_KEYS.pendientes);
}

/** Comprueba conectividad real con la API (navigator.onLine no basta). */
export async function pingApi(): Promise<boolean> {
  if (typeof window === 'undefined' || !navigator.onLine) return false;
  try {
    const res = await fetch(`${API_URL}/monitoreo/agentes`, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export type ConnectivityListener = (online: boolean) => void;

export function subscribeConnectivity(listener: ConnectivityListener): () => void {
  let active = true;

  const refresh = async () => {
    const ok = await pingApi();
    if (active) listener(ok);
  };

  const onBrowserOnline = () => {
    void refresh();
  };
  const onBrowserOffline = () => {
    listener(false);
  };

  window.addEventListener('online', onBrowserOnline);
  window.addEventListener('offline', onBrowserOffline);
  void refresh();
  const interval = window.setInterval(() => {
    void refresh();
  }, 12000);

  return () => {
    active = false;
    window.removeEventListener('online', onBrowserOnline);
    window.removeEventListener('offline', onBrowserOffline);
    window.clearInterval(interval);
  };
}
