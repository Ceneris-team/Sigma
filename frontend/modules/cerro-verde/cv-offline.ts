'use client';

/**
 * Modo offline de Cerro Verde.
 *
 * En la mina la tablet pierde la red a cada rato, y eso rompía las 12 pantallas
 * de agente de dos maneras:
 *
 *  1. Al abrir la ficha, el efecto de carga pedía proyecto/agentes/roster al
 *     API; si fallaba, la pantalla mostraba "No se encontró el proyecto para
 *     esta ficha" y no se podía llenar nada.
 *  2. Al guardar, el POST fallaba y lo escrito se perdía.
 *
 * Aquí viven las dos piezas que lo resuelven: `cvFetchCache` (lecturas de
 * contexto con respaldo en localStorage) y la cola de fichas pendientes.
 *
 * Esta es la ÚNICA cola de Cerro Verde: la llenan los formularios de agente y
 * la leen tanto "Borradores" como el panel de "Sincronización". Es deliberado
 * que no comparta nada con San Martín (`app/(dashboard)/campo/campo-offline.ts`):
 * distinta clave de almacenamiento y distinto formato, así que las fichas de un
 * programa nunca pueden aparecer en el otro.
 */

import { apiFetch } from '@/lib/api';
import { comprimirFotoCv } from './fotos-cv';

const PREFIJO_CACHE = 'cv_offline_cache_v1:';
const CLAVE_PENDIENTES = 'cv_offline_pendientes_v1';

/** Evento in-app para que el badge de la pestaña y el panel se reconteen sin
 *  recargar. `storage` solo avisa a OTRAS pestañas, no a la que escribió. */
export const EVENTO_PENDIENTES_CV = 'cv:pendientes-cambiaron';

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

function notificarCambio(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(EVENTO_PENDIENTES_CV));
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

/** Foto capturada sin conexión. Se guarda como data URL porque un `File` no es
 *  serializable a JSON; al sincronizar se reconstruye el binario. */
export interface FotoPendienteCv {
  /** `fotoNombre` con el que se subirá: identifica de qué campo salió. */
  nombre: string;
  dataUrl: string;
}

export interface FichaPendienteCv {
  idLocal: string;
  creadoEn: string;
  actualizadoEn: string;
  /** Slug del formulario (`/espacios/[codigo]/campo/<rutaAgente>`) para poder reabrirla. */
  rutaAgente: string;
  agenteNombre: string;
  proyectoId: string;
  proyectoNombre: string;
  /** Endpoint real al que se hará el POST cuando vuelva la conexión. */
  endpoint: string;
  dto: Record<string, unknown>;
  fotos: FotoPendienteCv[];
  // Copias planas de lo que la tabla de Borradores necesita mostrar sin
  // tener que destripar el `dto` de cada agente.
  fechaCampo: string;
  dniEvaluado: string | null;
  nombreEvaluado: string | null;
  nombreMonitorista: string | null;
  /** Motivo del último intento de subida fallido, para mostrarlo en el panel. */
  ultimoError?: string;
}

function nombreMonitoristaLocal(): string | null {
  const u = leer<{ nombres?: string; apellidos?: string }>('sigma_user');
  if (!u) return null;
  const nombre = `${u.nombres ?? ''} ${u.apellidos ?? ''}`.trim();
  return nombre || null;
}

export function listarPendientesCv(): FichaPendienteCv[] {
  // `fotos` se normaliza porque las fichas guardadas por la versión anterior
  // del módulo no tienen el campo.
  return (leer<FichaPendienteCv[]>(CLAVE_PENDIENTES) ?? []).map((f) => ({
    ...f,
    fotos: f.fotos ?? [],
  }));
}

export function contarPendientesCv(): number {
  return listarPendientesCv().length;
}

export function obtenerPendienteCv(idLocal: string): FichaPendienteCv | null {
  return listarPendientesCv().find((f) => f.idLocal === idLocal) ?? null;
}

export function eliminarPendienteCv(idLocal: string): void {
  escribir(
    CLAVE_PENDIENTES,
    listarPendientesCv().filter((f) => f.idLocal !== idLocal),
  );
  notificarCambio();
}

/** Línea de resumen para las tarjetas del panel de Sincronización. */
export function resumenPendienteCv(f: FichaPendienteCv): string {
  const quien = f.nombreEvaluado || f.dniEvaluado;
  return [quien, f.proyectoNombre].filter(Boolean).join(' · ') || 'Ficha de campo';
}

/** Convierte un `File` de un input a data URL, para poder guardarlo en
 *  localStorage junto con la ficha. */
export function fileADataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/**
 * Una foto tal como vive en el formulario de un agente: el archivo elegido, la
 * etiqueta con la que se subirá y cómo vaciar ese input una vez guardada.
 * Cada página arma su lista con este tipo y la comparte entre la subida online
 * y el guardado offline.
 */
export interface FotoDelFormularioCv {
  file: File | null;
  nombre: string;
  limpiar: () => void;
}

/**
 * Prepara para la cola las fotos que el monitorista adjuntó en el formulario.
 * Recibe la misma lista `(archivo, nombre)` que usa la subida online, así que
 * ambos caminos mandan exactamente las mismas etiquetas.
 */
export async function prepararFotosOfflineCv(
  items: { file: File | null; nombre: string }[],
): Promise<FotoPendienteCv[]> {
  const fotos: FotoPendienteCv[] = [];
  for (const { file, nombre } of items) {
    if (!file) continue;
    try {
      // Se comprime ANTES de convertir a data URL: en base64 la foto pesa ~1.33x
      // el archivo, y `localStorage` da unos 5 MB en total. Una sola foto de
      // cámara sin comprimir (6-12 MB) no cabe, y la ficha terminaba guardándose
      // sin fotos por el respaldo de cuota de `guardarPendienteCv`.
      const comprimida = await comprimirFotoCv(file);
      fotos.push({ nombre, dataUrl: await fileADataUrl(comprimida) });
    } catch {
      /* una foto ilegible no puede costar la ficha entera */
    }
  }
  return fotos;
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
  fotos?: FotoPendienteCv[];
}

export interface ResultadoGuardadoCv {
  idLocal: string;
  /** `false` si no se pudo escribir nada: el trabajo NO quedó guardado y el
   *  formulario tiene que avisarlo. */
  ok: boolean;
  /** `true` si la ficha se guardó pero hubo que dejar las fotos fuera por
   *  falta de espacio en el dispositivo. */
  fotosOmitidas: boolean;
}

/**
 * Alta o actualización de una ficha en la cola local. Devuelve el id local,
 * que el formulario debe conservar para que un segundo "Guardar borrador" sin
 * conexión actualice la misma entrada en vez de acumular copias.
 *
 * Las fotos en base64 pesan ~1.33x el archivo y localStorage da unos 5 MB en
 * total, así que un guardado con fotos puede exceder la cuota. Antes que perder
 * la ficha, se reintenta sin fotos y se avisa por `fotosOmitidas`.
 */
export function guardarPendienteCv(args: GuardarPendienteArgs): ResultadoGuardadoCv {
  const ahora = new Date().toISOString();
  const pendientes = listarPendientesCv();
  const idLocal =
    args.idLocal && esIdLocal(args.idLocal)
      ? args.idLocal
      : `${PREFIJO_ID_LOCAL}${crypto.randomUUID()}`;

  const previa = pendientes.find((f) => f.idLocal === idLocal);
  const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
  const registro: FichaPendienteCv = {
    idLocal,
    creadoEn: previa?.creadoEn ?? ahora,
    actualizadoEn: ahora,
    rutaAgente: args.rutaAgente,
    agenteNombre: args.agenteNombre,
    proyectoId: args.proyectoId,
    proyectoNombre: args.proyectoNombre,
    endpoint: args.endpoint,
    dto: args.dto,
    // Las fotos ya encoladas se conservan si este guardado no trae ninguna
    // nueva: el formulario limpia sus inputs tras adjuntarlas.
    fotos: args.fotos?.length ? [...(previa?.fotos ?? []), ...args.fotos] : previa?.fotos ?? [],
    fechaCampo: str(args.dto.fechaCampo) ?? '',
    dniEvaluado: str(args.dto.dniEvaluado),
    nombreEvaluado: str(args.dto.nombreEvaluado),
    nombreMonitorista: nombreMonitoristaLocal(),
  };

  const guardarCon = (r: FichaPendienteCv): boolean => {
    const lista = [...pendientes];
    const i = lista.findIndex((f) => f.idLocal === idLocal);
    if (i >= 0) lista[i] = r;
    else lista.push(r);
    return escribir(CLAVE_PENDIENTES, lista);
  };

  if (guardarCon(registro)) {
    notificarCambio();
    return { idLocal, ok: true, fotosOmitidas: false };
  }

  // Cuota excedida: el texto de la ficha es lo irrecuperable, las fotos se
  // pueden volver a tomar. Se sacrifican para salvar la ficha.
  if (registro.fotos.length > 0 && guardarCon({ ...registro, fotos: [] })) {
    notificarCambio();
    return { idLocal, ok: true, fotosOmitidas: true };
  }

  return { idLocal, ok: false, fotosOmitidas: registro.fotos.length > 0 };
}

/**
 * Guardado offline completo tal como lo necesita un formulario de agente:
 * convierte las fotos, encola la ficha y vacía los inputs ya encolados para
 * que un segundo "Guardar" no los duplique.
 *
 * Es el único punto que llaman las 12 pantallas, así que el comportamiento sin
 * conexión es idéntico en todas.
 */
export async function guardarOfflineCv(args: {
  /** `fichaId` actual del formulario: id local si ya se guardó sin red antes. */
  fichaId?: string;
  rutaAgente: string;
  agente: { nombre: string };
  proyecto: { id: string; nombre: string };
  endpoint: string;
  dto: unknown;
  fotos: FotoDelFormularioCv[];
}): Promise<{ idLocal: string; ok: boolean; aviso: string | null }> {
  const fotos = await prepararFotosOfflineCv(args.fotos);
  const guardado = guardarPendienteCv({
    idLocal: args.fichaId,
    rutaAgente: args.rutaAgente,
    agenteNombre: args.agente.nombre,
    proyectoId: args.proyecto.id,
    proyectoNombre: args.proyecto.nombre,
    endpoint: args.endpoint,
    dto: args.dto as Record<string, unknown>,
    fotos,
  });

  if (!guardado.ok) {
    return {
      idLocal: guardado.idLocal,
      ok: false,
      aviso:
        'No hay espacio en este dispositivo para guardar la ficha. Sincroniza o elimina fichas pendientes y vuelve a intentarlo.',
    };
  }

  if (!guardado.fotosOmitidas) {
    for (const f of args.fotos) if (f.file) f.limpiar();
  }

  return {
    idLocal: guardado.idLocal,
    ok: true,
    aviso: guardado.fotosOmitidas
      ? 'La ficha se guardó en el dispositivo, pero no hubo espacio para las fotos: vuelve a adjuntarlas cuando la reabras con conexión.'
      : null,
  };
}

function marcarError(idLocal: string, mensaje: string): void {
  escribir(
    CLAVE_PENDIENTES,
    listarPendientesCv().map((f) => (f.idLocal === idLocal ? { ...f, ultimoError: mensaje } : f)),
  );
  notificarCambio();
}

function dataUrlABlob(dataUrl: string): Blob {
  const [meta, base64] = dataUrl.split(',');
  const mime = /data:(.*?);base64/.exec(meta)?.[1] ?? 'image/jpeg';
  const binario = atob(base64);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/**
 * Sube UNA ficha de la cola. Si el servidor la acepta sale de la cola; si
 * falla se queda con `ultimoError` para reintentar.
 *
 * Siempre fuerza `accion: 'borrador'`: lo capturado sin conexión entra como
 * borrador y es el monitorista quien decide después si pasa a revisión.
 */
export async function sincronizarPendienteCv(
  idLocal: string,
): Promise<{ ok: true; fichaId: string | null } | { ok: false; error: string }> {
  const ficha = obtenerPendienteCv(idLocal);
  if (!ficha) return { ok: false, error: 'La ficha ya no está en este dispositivo.' };

  // El id local no existe en la BD: mandarlo haría que el backend intentara
  // actualizar una ficha inexistente. Se quita para que cree una nueva. Un
  // `fichaId` real (borrador del servidor editado sin red) sí se conserva.
  const { fichaId, ...resto } = ficha.dto as { fichaId?: unknown };
  const cuerpo = !fichaId || esIdLocal(fichaId as string) ? resto : ficha.dto;

  let fichaIdCreada: string | null = null;
  try {
    const res = await apiFetch<{ fichaId?: string }>(ficha.endpoint, {
      method: 'POST',
      body: { ...cuerpo, accion: 'borrador' },
    });
    fichaIdCreada = res?.fichaId ?? null;
  } catch (e) {
    const mensaje = e instanceof Error ? e.message : 'No se pudo subir la ficha.';
    marcarError(idLocal, mensaje);
    return { ok: false, error: mensaje };
  }

  // A partir de aquí la ficha YA está en la BD. Lo que sigue es
  // complementario: si falla, no se reintenta la ficha entera (se duplicaría).
  if (fichaIdCreada) {
    try {
      await apiFetch(`/monitoreo/fichas/${fichaIdCreada}/marcar-origen-offline`, {
        method: 'PATCH',
      });
    } catch {
      /* el origen offline es solo informativo en la UI */
    }

    for (const foto of ficha.fotos) {
      try {
        const form = new FormData();
        form.append('foto', dataUrlABlob(foto.dataUrl), foto.nombre);
        form.append('fotoNombre', foto.nombre);
        await apiFetch(`/monitoreo/fichas/${fichaIdCreada}/fotos`, {
          method: 'POST',
          body: form,
          isFormData: true,
        });
      } catch {
        /* la ficha ya se guardó; esta foto habrá que readjuntarla a mano */
      }
    }
  }

  eliminarPendienteCv(idLocal);
  return { ok: true, fichaId: fichaIdCreada };
}

/**
 * Sube toda la cola, una por una (secuencial: el backend genera el código de
 * cadena por orden de llegada y en paralelo se pisarían). Las que fallan se
 * quedan encoladas, así que es seguro llamarla de más.
 */
export async function sincronizarPendientesCv(): Promise<{ subidas: number; fallidas: number }> {
  const pendientes = listarPendientesCv();
  if (pendientes.length === 0) return { subidas: 0, fallidas: 0 };

  let subidas = 0;
  let fallidas = 0;
  for (const ficha of pendientes) {
    const res = await sincronizarPendienteCv(ficha.idLocal);
    if (res.ok) subidas++;
    else fallidas++;
  }
  notificarCambio();
  return { subidas, fallidas };
}
