'use client';

/**
 * Modo offline de Cerro Verde.
 *
 * En la mina la tablet pierde la red a cada rato, y hasta ahora eso rompía las
 * 12 pantallas de agente de dos maneras:
 *
 *  1. Al abrir la ficha, el efecto de carga pedía proyecto/agentes/roster al
 *     API; si fallaba, la pantalla mostraba "No se encontró el proyecto para
 *     esta ficha" y no se podía llenar nada.
 *  2. Al guardar, el POST fallaba y lo escrito se perdía.
 *
 * Aquí van las dos piezas que lo resuelven, sin tocar nada de San Martín:
 * `cvFetchCache` (lecturas de contexto con respaldo en localStorage) y la cola
 * de fichas pendientes (`guardarPendienteCv` / `sincronizarPendientesCv`).
 *
 * Limitación conocida: las FOTOS no viajan en la cola. Son objetos `File`, no
 * son serializables a JSON y en base64 reventarían la cuota de localStorage
 * (~5 MB). Una ficha guardada sin conexión conserva todo el texto; las fotos
 * hay que volver a adjuntarlas al reabrirla ya con red.
 */

import { apiFetch } from '@/lib/api';

const PREFIJO_CACHE = 'cv_offline_cache_v1:';
const CLAVE_PENDIENTES = 'cv_offline_pendientes_v1';

/** Las fichas aún no sincronizadas usan este prefijo como id, para que nunca
 *  se confundan con un UUID real del backend. */
export const PREFIJO_ID_LOCAL = 'local-';

export function esIdLocal(id: string | null | undefined): boolean {
  return typeof id === 'string' && id.startsWith(PREFIJO_ID_LOCAL);
}

function leer<T>(clave: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(clave);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function escribir(clave: string, valor: unknown): boolean {
  if (typeof window === 'undefined') return false;
  try {
    localStorage.setItem(clave, JSON.stringify(valor));
    return true;
  } catch {
    /* cuota llena o modo privado */
    return false;
  }
}

/**
 * GET con respaldo local. Devuelve lo del API y lo cachea; si el API no
 * responde (sin red, backend caído) devuelve la última copia buena. Solo
 * propaga el error si nunca se llegó a cachear nada — es decir, si el
 * monitorista jamás abrió esa pantalla con conexión.
 */
export async function cvFetchCache<T>(path: string): Promise<T> {
  try {
    const data = await apiFetch<T>(path);
    escribir(PREFIJO_CACHE + path, data);
    return data;
  } catch (e) {
    const cacheado = leer<T>(PREFIJO_CACHE + path);
    if (cacheado !== null) return cacheado;
    throw e;
  }
}

export interface FichaPendienteCv {
  idLocal: string;
  creadoEn: string;
  actualizadoEn: string;
  /** Slug de la ruta (`/inicioCV/<rutaAgente>`) para poder reabrirla. */
  rutaAgente: string;
  agenteNombre: string;
  proyectoId: string;
  proyectoNombre: string;
  /** Endpoint real al que se hará el POST cuando vuelva la conexión. */
  endpoint: string;
  dto: Record<string, unknown>;
  // Copias planas de lo que la tabla de Borradores necesita mostrar sin
  // tener que destripar el `dto` de cada agente.
  fechaCampo: string;
  dniEvaluado: string | null;
  nombreEvaluado: string | null;
  nombreMonitorista: string | null;
}

function nombreMonitoristaLocal(): string | null {
  const u = leer<{ nombres?: string; apellidos?: string }>('sigma_user');
  if (!u) return null;
  const nombre = `${u.nombres ?? ''} ${u.apellidos ?? ''}`.trim();
  return nombre || null;
}

export function listarPendientesCv(): FichaPendienteCv[] {
  return leer<FichaPendienteCv[]>(CLAVE_PENDIENTES) ?? [];
}

export function obtenerPendienteCv(idLocal: string): FichaPendienteCv | null {
  return listarPendientesCv().find((f) => f.idLocal === idLocal) ?? null;
}

export function eliminarPendienteCv(idLocal: string): void {
  escribir(CLAVE_PENDIENTES, listarPendientesCv().filter((f) => f.idLocal !== idLocal));
}

interface GuardarPendienteArgs {
  /** Id local si se está reeditando un borrador offline; vacío si es nueva. */
  idLocal?: string;
  rutaAgente: string;
  agenteNombre: string;
  proyectoId: string;
  proyectoNombre: string;
  endpoint: string;
  dto: Record<string, unknown>;
}

/**
 * Alta o actualización de una ficha en la cola local. Devuelve el id local,
 * que el formulario debe conservar para que un segundo "Guardar borrador" sin
 * conexión actualice la misma entrada en vez de acumular copias.
 */
export function guardarPendienteCv(args: GuardarPendienteArgs): string {
  const ahora = new Date().toISOString();
  const pendientes = listarPendientesCv();
  const idLocal =
    args.idLocal && esIdLocal(args.idLocal)
      ? args.idLocal
      : `${PREFIJO_ID_LOCAL}${crypto.randomUUID()}`;

  const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
  const registro: FichaPendienteCv = {
    idLocal,
    creadoEn: pendientes.find((f) => f.idLocal === idLocal)?.creadoEn ?? ahora,
    actualizadoEn: ahora,
    rutaAgente: args.rutaAgente,
    agenteNombre: args.agenteNombre,
    proyectoId: args.proyectoId,
    proyectoNombre: args.proyectoNombre,
    endpoint: args.endpoint,
    dto: args.dto,
    fechaCampo: str(args.dto.fechaCampo) ?? '',
    dniEvaluado: str(args.dto.dniEvaluado),
    nombreEvaluado: str(args.dto.nombreEvaluado),
    nombreMonitorista: nombreMonitoristaLocal(),
  };

  const i = pendientes.findIndex((f) => f.idLocal === idLocal);
  if (i >= 0) pendientes[i] = registro;
  else pendientes.push(registro);
  escribir(CLAVE_PENDIENTES, pendientes);
  return idLocal;
}

/**
 * Sube todo lo pendiente. Cada ficha que entra bien se saca de la cola; las que
 * fallan se quedan para el siguiente intento, así que es seguro llamarla de
 * más. Siempre fuerza `accion: 'borrador'`: lo capturado sin conexión entra
 * como borrador y es el monitorista quien decide después si pasa a revisión.
 */
export async function sincronizarPendientesCv(): Promise<{ subidas: number; fallidas: number }> {
  const pendientes = listarPendientesCv();
  if (pendientes.length === 0) return { subidas: 0, fallidas: 0 };

  let subidas = 0;
  let fallidas = 0;
  const quedan: FichaPendienteCv[] = [];

  for (const ficha of pendientes) {
    // El id local no existe en la BD: mandarlo haría que el backend intentara
    // actualizar una ficha inexistente. Se quita para que cree una nueva.
    const { fichaId, ...resto } = ficha.dto as { fichaId?: unknown };
    const cuerpo = esIdLocal(fichaId as string) || !fichaId ? resto : ficha.dto;
    try {
      await apiFetch(ficha.endpoint, {
        method: 'POST',
        body: { ...cuerpo, accion: 'borrador' },
      });
      subidas++;
    } catch {
      fallidas++;
      quedan.push(ficha);
    }
  }

  escribir(CLAVE_PENDIENTES, quedan);
  return { subidas, fallidas };
}
