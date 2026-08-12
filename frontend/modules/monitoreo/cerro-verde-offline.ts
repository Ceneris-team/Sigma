/**
 * Cola de sincronización de cadenas de Cerro Verde.
 *
 * Cerro Verde no tenía nada offline: si un monitorista llenaba una cadena sin
 * señal (que es lo normal en mina), el guardado fallaba y se perdía. Esto es el
 * equivalente de `app/(dashboard)/campo/campo-offline.ts` de San Martín, pero
 * **deliberadamente separado**: distinta clave de almacenamiento, distinto
 * formato de entrada y sin ninguna de sus cachés de catálogos. Las dos colas no
 * se mezclan nunca, y tocar esta no puede afectar a San Martín.
 *
 * Estado actual del cableado: la cola, la subida y el panel de "Sincronización"
 * están completos y funcionando. Lo que **todavía no** está hecho es que los 12
 * formularios de agente CV llamen a `guardarCadenaPendienteCv()` cuando no hay
 * conexión — eso se hace agente por agente (regla del proyecto: una
 * funcionalidad por tanda). Hasta entonces la cola existe pero se llena solo
 * desde `guardarCadenaPendienteCv`, que ya está lista para usarse.
 */

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

/** Clave propia de CV: nunca comparte almacenamiento con San Martín. */
const CLAVE_PENDIENTES = 'cv:cadenas-pendientes';

/** Evento in-app para que el badge de la pestaña y el panel se reconteen. */
export const EVENTO_CADENAS_CV_SINCRONIZADAS = 'cv:cadenas-sincronizadas';

export interface CadenaPendienteCv {
  /** Id local (no es el `fichaId` del servidor, que aún no existe). */
  id: string;
  /** Ruta del backend a la que se enviará, p. ej. `/monitoreo/fichas/polvo`. */
  endpoint: string;
  /** Cuerpo tal cual lo mandaría el formulario si hubiera conexión. */
  payload: Record<string, unknown>;
  /** Nombre del agente, para mostrarlo en la lista. */
  agenteNombre: string;
  /** Línea de resumen (colaborador, código de cadena…). */
  resumen: string;
  fechaCampo: string | null;
  /** ISO del momento en que se guardó en este dispositivo. */
  guardadoEn: string;
  /** Último error de subida, si el intento anterior falló. */
  ultimoError?: string;
}

function leerPendientes(): CadenaPendienteCv[] {
  if (typeof window === 'undefined') return [];
  try {
    const crudo = window.localStorage.getItem(CLAVE_PENDIENTES);
    if (!crudo) return [];
    const data = JSON.parse(crudo);
    return Array.isArray(data) ? (data as CadenaPendienteCv[]) : [];
  } catch {
    // JSON corrupto: se trata como cola vacía en vez de romper la pantalla.
    return [];
  }
}

/** Devuelve `false` si la escritura falló (cuota excedida por fotos en base64). */
function escribirPendientes(items: CadenaPendienteCv[]): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(CLAVE_PENDIENTES, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}

function notificarCambio(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(EVENTO_CADENAS_CV_SINCRONIZADAS));
}

/** Cadenas guardadas en este dispositivo, más recientes primero. */
export function listarCadenasPendientesCv(): CadenaPendienteCv[] {
  return leerPendientes().sort((a, b) => b.guardadoEn.localeCompare(a.guardadoEn));
}

export function contarCadenasPendientesCv(): number {
  return leerPendientes().length;
}

/**
 * Encola una cadena para subirla después. La llama el formulario del agente
 * cuando el guardado online falla por falta de conexión.
 *
 * Devuelve el id local, o `null` si no se pudo escribir en el dispositivo — en
 * ese caso el formulario **tiene que avisar al usuario**, porque su trabajo no
 * quedó guardado en ningún lado.
 */
export function guardarCadenaPendienteCv(entrada: {
  endpoint: string;
  payload: Record<string, unknown>;
  agenteNombre: string;
  resumen: string;
  fechaCampo?: string | null;
}): string | null {
  const item: CadenaPendienteCv = {
    id: `cv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    endpoint: entrada.endpoint,
    payload: entrada.payload,
    agenteNombre: entrada.agenteNombre,
    resumen: entrada.resumen,
    fechaCampo: entrada.fechaCampo ?? null,
    guardadoEn: new Date().toISOString(),
  };
  const ok = escribirPendientes([...leerPendientes(), item]);
  if (!ok) return null;
  notificarCambio();
  return item.id;
}

export function eliminarCadenaPendienteCv(id: string): boolean {
  const restantes = leerPendientes().filter((c) => c.id !== id);
  const ok = escribirPendientes(restantes);
  if (ok) notificarCambio();
  return ok;
}

function marcarError(id: string, mensaje: string): void {
  escribirPendientes(leerPendientes().map((c) => (c.id === id ? { ...c, ultimoError: mensaje } : c)));
}

/**
 * Sube una cadena. Si el servidor la acepta, sale de la cola local.
 * Un fallo deja la cadena en la cola con `ultimoError` para reintentar.
 */
export async function sincronizarCadenaPendienteCv(
  id: string,
): Promise<{ ok: true; fichaId: string | null } | { ok: false; error: string }> {
  const item = leerPendientes().find((c) => c.id === id);
  if (!item) return { ok: false, error: 'La cadena ya no está en este dispositivo.' };

  try {
    const res = await fetch(`${API_URL}${item.endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(item.payload),
    });

    if (!res.ok) {
      let mensaje = `El servidor respondió ${res.status}.`;
      try {
        const j = await res.json();
        if (j?.message) mensaje = Array.isArray(j.message) ? j.message.join('. ') : String(j.message);
      } catch {
        /* respuesta no-JSON: se queda el mensaje genérico */
      }
      marcarError(id, mensaje);
      notificarCambio();
      return { ok: false, error: mensaje };
    }

    let fichaId: string | null = null;
    try {
      const j = (await res.json()) as { fichaId?: string };
      fichaId = j?.fichaId ?? null;
    } catch {
      /* algunos endpoints responden vacío: la subida igual fue correcta */
    }

    eliminarCadenaPendienteCv(id);
    return { ok: true, fichaId };
  } catch {
    const mensaje = 'Sin conexión con el servidor.';
    marcarError(id, mensaje);
    notificarCambio();
    return { ok: false, error: mensaje };
  }
}

/** Sube toda la cola, una por una (secuencial: el backend genera el código de
 *  cadena por orden de llegada y en paralelo se pisarían). */
export async function sincronizarCadenasPendientesCv(): Promise<{
  sincronizadas: number;
  fallidas: number;
}> {
  let sincronizadas = 0;
  let fallidas = 0;
  for (const item of leerPendientes()) {
    const res = await sincronizarCadenaPendienteCv(item.id);
    if (res.ok) sincronizadas += 1;
    else fallidas += 1;
  }
  notificarCambio();
  return { sincronizadas, fallidas };
}

/** `navigator.onLine` miente (dice "online" con wifi sin salida): se confirma
 *  contra un endpoint real del backend. */
export async function hayConexionCv(): Promise<boolean> {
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

/** Observa la conectividad real. Devuelve la función de baja. */
export function suscribirConexionCv(listener: (online: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  let activo = true;

  const refrescar = async () => {
    const ok = await hayConexionCv();
    if (activo) listener(ok);
  };
  const alVolver = () => void refrescar();
  const alCaer = () => listener(false);

  window.addEventListener('online', alVolver);
  window.addEventListener('offline', alCaer);
  void refrescar();
  const intervalo = window.setInterval(() => void refrescar(), 15000);

  return () => {
    activo = false;
    window.removeEventListener('online', alVolver);
    window.removeEventListener('offline', alCaer);
    window.clearInterval(intervalo);
  };
}
