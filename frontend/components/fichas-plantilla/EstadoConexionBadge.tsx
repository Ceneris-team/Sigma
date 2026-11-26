'use client';

import { useSyncExternalStore } from 'react';
import { IconWifi, IconWifiOff } from '@tabler/icons-react';
import { getApiUrl } from '@/lib/api-url';

/**
 * Estado de conexión REAL para el flujo offline de Cerro Verde.
 *
 * `navigator.onLine` por sí solo no sirve: solo dice si el sistema tiene una
 * interfaz de red levantada (wifi/datos conectados). Con el backend caído —o
 * con la tablet enganchada a un AP de la mina que no enruta a la oficina—
 * sigue devolviendo `true` y el badge se quedaba en verde aunque no se pudiera
 * guardar nada. Por eso además sondeamos el API cada 5 s.
 *
 * Criterio: hay conexión si el backend RESPONDE algo que no sea un fallo de
 * pasarela. Un 401 (sesión vencida) o un 404 igual prueban que el API está
 * vivo; en cambio `fetch` lanzando (sin red) o un 5xx (Next no pudo reenviar
 * al backend, o nginx devuelve 502/503) significan que no hay a dónde guardar.
 *
 * Un único sondeo compartido por todos los consumidores: la página del agente
 * usa el hook y además renderiza el badge, que lo vuelve a usar — con un poller
 * por hook serían dos peticiones cada 5 s por pantalla.
 */

const INTERVALO_MS = 5000;
const TIMEOUT_MS = 4000;

let online = true;
let enVuelo = false;
let timer: ReturnType<typeof setInterval> | null = null;
const suscriptores = new Set<() => void>();

function publicar(valor: boolean) {
  if (valor === online) return;
  online = valor;
  suscriptores.forEach((notificar) => notificar());
}

async function sondear(): Promise<void> {
  if (enVuelo) return;
  // Sin interfaz de red no hace falta gastar la petición: ya sabemos la respuesta.
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    publicar(false);
    return;
  }
  enVuelo = true;
  const ctrl = new AbortController();
  const corte = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${getApiUrl()}`, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'include',
      signal: ctrl.signal,
    });
    publicar(res.status < 500);
  } catch {
    // Red caída, DNS, o el sondeo excedió TIMEOUT_MS.
    publicar(false);
  } finally {
    clearTimeout(corte);
    enVuelo = false;
  }
}

const alCambiarRed = () => {
  void sondear();
};

function suscribir(notificar: () => void): () => void {
  suscriptores.add(notificar);
  if (!timer) {
    window.addEventListener('online', alCambiarRed);
    window.addEventListener('offline', alCambiarRed);
    timer = setInterval(() => void sondear(), INTERVALO_MS);
    void sondear();
  }
  return () => {
    suscriptores.delete(notificar);
    if (suscriptores.size > 0 || !timer) return;
    clearInterval(timer);
    timer = null;
    window.removeEventListener('online', alCambiarRed);
    window.removeEventListener('offline', alCambiarRed);
  };
}

/** `true` mientras el API responda. Se refresca solo cada 5 s. */
export function useEstadoConexion(): { online: boolean } {
  // En SSR no hay sondeo: asumimos online y el cliente corrige al montar.
  const valor = useSyncExternalStore(
    suscribir,
    () => online,
    () => true,
  );
  return { online: valor };
}

/**
 * Indicador visual: verde parpadeando cuando el API responde, naranja fijo
 * cuando no. Le dice al monitorista si al guardar la ficha va a sincronizar o
 * va a quedar en modo borrador en el dispositivo.
 */
export function EstadoConexionBadge() {
  const { online: hayConexion } = useEstadoConexion();

  const color = hayConexion ? '#10b981' : '#f97316';
  const label = hayConexion ? 'En línea' : 'Sin conexión';
  const detalle = hayConexion
    ? 'Las fichas se sincronizarán al guardar.'
    : 'Modo borrador: las fichas se guardarán como borrador en el dispositivo hasta recuperar conexión.';

  return (
    <span
      className="inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide"
      style={{
        borderColor: `${color}55`,
        background: `${color}18`,
        color,
      }}
      title={detalle}
      aria-label={`${label}. ${detalle}`}
    >
      <span className="relative flex h-2 w-2 items-center justify-center">
        {hayConexion && (
          <span
            className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75"
            style={{ background: color }}
          />
        )}
        <span
          className="relative inline-flex h-2 w-2 rounded-full"
          style={{ background: color }}
        />
      </span>
      {hayConexion ? <IconWifi size={13} /> : <IconWifiOff size={13} />}
      {label}
    </span>
  );
}
