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
 * Aquí viven las dos piezas que lo resuelven: `plantillaFetchCache` (lecturas de
 * contexto con respaldo en localStorage) y la cola de fichas pendientes.
 *
 * HU-27: la cola ya no vive en localStorage sino cifrada en IndexedDB (ver
 * `lib/offline/almacen-offline.ts`); la de localStorage se migra sola la
 * primera vez. Se sube sola al volver la red (`SincronizadorOffline`).
 *
 * Esta es la ÚNICA cola de Cerro Verde: la llenan los formularios de agente y
 * la leen tanto "Borradores" como el panel de "Sincronización". Es deliberado
 * que no comparta nada con San Martín (`app/(dashboard)/campo/campo-offline.ts`):
 * distinta clave de almacenamiento y distinto formato, así que las fichas de un
 * programa nunca pueden aparecer en el otro.
 */

import { ApiError, apiFetch } from '@/lib/api';
import { reintentarSiEnCurso } from '@/lib/offline/reintento-en-curso';
import {
  eliminarOffline,
  guardarOffline,
  listarMetaOffline,
  listarOffline,
  migrarDesdeLocalStorage,
  obtenerOffline,
  solicitarPersistenciaOffline,
  suscribirCambiosOffline,
  type MetaRegistro,
} from '@/lib/offline/almacen-offline';
import { comprimirFotoPlantilla } from './fotos-plantilla';

const PREFIJO_CACHE = 'cv_offline_cache_v1:';
/** Cola vieja (texto plano): solo se lee para migrarla al almacén cifrado. */
const CLAVE_PENDIENTES = 'cv_offline_pendientes_v1';

/** Evento in-app para que el badge de la pestaña y el panel se reconteen sin
 *  recargar. `storage` solo avisa a OTRAS pestañas, no a la que escribió. */
export const EVENTO_PENDIENTES_PLANTILLA = 'cv:pendientes-cambiaron';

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
  window.dispatchEvent(new Event(EVENTO_PENDIENTES_PLANTILLA));
}

/**
 * GET con respaldo local. Devuelve lo del API y lo cachea; si el API no
 * responde (sin red, backend caído) devuelve la última copia buena. Solo
 * propaga el error si nunca se llegó a cachear nada — es decir, si el
 * monitorista jamás abrió esa pantalla con conexión.
 */
export async function plantillaFetchCache<T>(path: string): Promise<T> {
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
export interface FotoPendientePlantilla {
  /** `fotoNombre` con el que se subirá: identifica de qué campo salió. */
  nombre: string;
  dataUrl: string;
}

export interface FichaPendientePlantilla {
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
  fotos: FotoPendientePlantilla[];
  // Copias planas de lo que la tabla de Borradores necesita mostrar sin
  // tener que destripar el `dto` de cada agente.
  fechaCampo: string;
  dniEvaluado: string | null;
  nombreEvaluado: string | null;
  nombreMonitorista: string | null;
  /** Motivo del último intento de subida fallido, para mostrarlo en el panel. */
  ultimoError?: string;
  /** HU-27: el servidor la rechazó por sus datos (400/422…): la subida
   *  automática no la reintenta hasta que se vuelva a guardar o se suba a mano. */
  rechazada?: boolean;
  /** HU-27: id de la ficha ya creada en el servidor. Si la subida se cortó
   *  después de crearla, el reintento solo completa las fotos. */
  fichaIdServidor?: string | null;
  /** HU-27: índices de `fotos` que ya se subieron. */
  fotosSubidas?: number[];
}

/** Colección cifrada (IndexedDB) de Cerro Verde. Distinta de la de San Martín. */
const COLECCION_PLANTILLA = 'campo-cv-fichas';

function metaPlantilla(f: FichaPendientePlantilla): MetaRegistro {
  return { conError: !!f.ultimoError, rechazada: !!f.rechazada };
}

/** Pasa la cola vieja de localStorage (texto plano) al almacén cifrado. */
function asegurarMigracionPlantilla(): Promise<void> {
  return migrarDesdeLocalStorage<FichaPendientePlantilla>(CLAVE_PENDIENTES, COLECCION_PLANTILLA, (f) => {
    const ficha = { ...f, fotos: f.fotos ?? [] };
    return { id: ficha.idLocal, valor: ficha, meta: metaPlantilla(ficha) };
  });
}

async function escribirPendientePlantilla(f: FichaPendientePlantilla): Promise<void> {
  await guardarOffline(COLECCION_PLANTILLA, f.idLocal, f, metaPlantilla(f));
  notificarCambio();
}

function nombreMonitoristaLocal(): string | null {
  const u = leer<{ nombres?: string; apellidos?: string }>('sigma_user');
  if (!u) return null;
  const nombre = `${u.nombres ?? ''} ${u.apellidos ?? ''}`.trim();
  return nombre || null;
}

export async function listarPendientesPlantilla(): Promise<FichaPendientePlantilla[]> {
  await asegurarMigracionPlantilla();
  // `fotos` se normaliza porque las fichas guardadas por la versión anterior
  // del módulo no tienen el campo.
  return (await listarOffline<FichaPendientePlantilla>(COLECCION_PLANTILLA)).map((e) => ({
    ...e.valor,
    fotos: e.valor.fotos ?? [],
  }));
}

/** Conteo sin descifrar (solo la parte en claro): para badges. */
export async function contarPendientesPlantilla(): Promise<number> {
  await asegurarMigracionPlantilla();
  return (await listarMetaOffline(COLECCION_PLANTILLA)).length;
}

/** Total y cuántas tienen error, sin descifrar: para el indicador global. */
export async function contarPendientesPlantillaDetalle(): Promise<{ total: number; conError: number }> {
  await asegurarMigracionPlantilla();
  const metas = await listarMetaOffline(COLECCION_PLANTILLA);
  return { total: metas.length, conError: metas.filter((m) => m.meta.conError === true).length };
}

export async function obtenerPendientePlantilla(idLocal: string): Promise<FichaPendientePlantilla | null> {
  await asegurarMigracionPlantilla();
  const entrada = await obtenerOffline<FichaPendientePlantilla>(COLECCION_PLANTILLA, idLocal);
  return entrada ? { ...entrada.valor, fotos: entrada.valor.fotos ?? [] } : null;
}

export async function eliminarPendientePlantilla(idLocal: string): Promise<void> {
  await eliminarOffline(COLECCION_PLANTILLA, idLocal);
  notificarCambio();
}

/** Suscribe a cambios de la cola (en esta y en otras pestañas). */
export function suscribirPendientesPlantilla(alCambiar: () => void): () => void {
  const desuscribir = suscribirCambiosOffline(COLECCION_PLANTILLA, alCambiar);
  window.addEventListener(EVENTO_PENDIENTES_PLANTILLA, alCambiar);
  return () => {
    desuscribir();
    window.removeEventListener(EVENTO_PENDIENTES_PLANTILLA, alCambiar);
  };
}

/** Línea de resumen para las tarjetas del panel de Sincronización. */
export function resumenPendientePlantilla(f: FichaPendientePlantilla): string {
  const quien = f.nombreEvaluado || f.dniEvaluado;
  return [quien, f.proyectoNombre].filter(Boolean).join(' · ') || 'Ficha de campo';
}

/** Convierte un `File` de un input a data URL, para poder guardarlo en el
 *  almacén offline junto con la ficha. */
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
export interface FotoDelFormularioPlantilla {
  file: File | null;
  nombre: string;
  limpiar: () => void;
}

/**
 * Prepara para la cola las fotos que el monitorista adjuntó en el formulario.
 * Recibe la misma lista `(archivo, nombre)` que usa la subida online, así que
 * ambos caminos mandan exactamente las mismas etiquetas.
 */
export async function prepararFotosOfflinePlantilla(
  items: { file: File | null; nombre: string }[],
): Promise<FotoPendientePlantilla[]> {
  const fotos: FotoPendientePlantilla[] = [];
  for (const { file, nombre } of items) {
    if (!file) continue;
    try {
      // Se comprime ANTES de convertir a data URL: en base64 la foto pesa
      // ~1.33x el archivo. IndexedDB admite mucho más que localStorage, pero
      // el espacio del dispositivo sigue siendo finito y la subida, más lenta.
      const comprimida = await comprimirFotoPlantilla(file);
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
  fotos?: FotoPendientePlantilla[];
}

export interface ResultadoGuardadoPlantilla {
  idLocal: string;
  /** `false` si no se pudo escribir nada: el trabajo NO quedó guardado y el
   *  formulario tiene que avisarlo. */
  ok: boolean;
  /** `true` si la ficha se guardó pero hubo que dejar las fotos fuera por
   *  falta de espacio en el dispositivo. */
  fotosOmitidas: boolean;
  /** Motivo si `ok` es `false`. */
  error?: string;
}

/**
 * Alta o actualización de una ficha en la cola local (cifrada). Devuelve el id
 * local, que el formulario debe conservar para que un segundo "Guardar
 * borrador" sin conexión actualice la misma entrada en vez de acumular copias.
 *
 * Si el dispositivo se queda sin espacio, antes que perder la ficha se
 * reintenta sin fotos y se avisa por `fotosOmitidas`.
 */
export async function guardarPendientePlantilla(args: GuardarPendienteArgs): Promise<ResultadoGuardadoPlantilla> {
  const ahora = new Date().toISOString();
  const idLocal =
    args.idLocal && esIdLocal(args.idLocal)
      ? args.idLocal
      : `${PREFIJO_ID_LOCAL}${crypto.randomUUID()}`;

  let previa: FichaPendientePlantilla | null = null;
  try {
    previa = await obtenerPendientePlantilla(idLocal);
  } catch {
    previa = null;
  }
  const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
  const registro: FichaPendientePlantilla = {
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
    // Re-guardarla (corregida) la vuelve elegible para la subida automática.
    ultimoError: undefined,
    rechazada: false,
    fichaIdServidor: previa?.fichaIdServidor ?? null,
    fotosSubidas: previa?.fotosSubidas ?? [],
  };

  try {
    await escribirPendientePlantilla(registro);
    void solicitarPersistenciaOffline();
    return { idLocal, ok: true, fotosOmitidas: false };
  } catch (e) {
    const error = e instanceof Error ? e.message : 'No se pudo guardar la ficha en este dispositivo.';
    // Sin espacio: el texto de la ficha es lo irrecuperable, las fotos se
    // pueden volver a tomar. Se sacrifican para salvar la ficha.
    if (registro.fotos.length > 0) {
      try {
        await escribirPendientePlantilla({ ...registro, fotos: [], fotosSubidas: [] });
        return { idLocal, ok: true, fotosOmitidas: true };
      } catch {
        /* tampoco cabe sin fotos */
      }
    }
    return { idLocal, ok: false, fotosOmitidas: registro.fotos.length > 0, error };
  }
}

/**
 * Guardado offline completo tal como lo necesita un formulario de agente:
 * convierte las fotos, encola la ficha y vacía los inputs ya encolados para
 * que un segundo "Guardar" no los duplique.
 *
 * Es el único punto que llaman las 12 pantallas, así que el comportamiento sin
 * conexión es idéntico en todas.
 */
export async function guardarOfflinePlantilla(args: {
  /** `fichaId` actual del formulario: id local si ya se guardó sin red antes. */
  fichaId?: string;
  rutaAgente: string;
  agente: { nombre: string };
  proyecto: { id: string; nombre: string };
  endpoint: string;
  dto: unknown;
  fotos: FotoDelFormularioPlantilla[];
}): Promise<{ idLocal: string; ok: boolean; aviso: string | null }> {
  const fotos = await prepararFotosOfflinePlantilla(args.fotos);
  const guardado = await guardarPendientePlantilla({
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
        guardado.error ??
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

function dataUrlABlob(dataUrl: string): Blob {
  const [meta, base64] = dataUrl.split(',');
  const mime = /data:(.*?);base64/.exec(meta)?.[1] ?? 'image/jpeg';
  const binario = atob(base64);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** Nombre de archivo con la extensión de su tipo real. El backend decide el
 *  formato por la extensión (`Formato no permitido. Usa JPG, PNG o PDF.`) y la
 *  cola guarda la etiqueta del campo ("Foto 1"), que no la trae. */
function nombreArchivoFoto(nombre: string, blob: Blob): string {
  if (/\.(jpe?g|png|pdf)$/i.test(nombre)) return nombre;
  const ext = blob.type === 'image/png' ? 'png' : blob.type === 'application/pdf' ? 'pdf' : 'jpg';
  return `${nombre.replace(/[^\w.-]+/g, '_') || 'foto'}.${ext}`;
}

/** El servidor rechazó la ficha por sus datos: reintentarla sola no sirve. */
function esRechazoPermanente(e: unknown): boolean {
  if (!(e instanceof ApiError)) return false;
  // 0: sin red; 401: sesión vencida; 408/429: pasajeros; 409: la misma subida
  // sigue en curso en el servidor (Idempotency-Key).
  return e.status >= 400 && e.status < 500 && ![401, 408, 409, 429].includes(e.status);
}

/**
 * Sube UNA ficha de la cola, por pasos, guardando el avance tras cada uno:
 * (1) la ficha, (2) cada foto. Cada paso lleva `Idempotency-Key`, así que si
 * la señal se corta a mitad el reintento no duplica nada y retoma donde quedó.
 * La ficha sale de la cola SOLO cuando todo lo suyo está en el servidor.
 *
 * Siempre fuerza `accion: 'borrador'`: lo capturado sin conexión entra como
 * borrador y es el monitorista quien decide después si pasa a revisión.
 */
export async function sincronizarPendientePlantilla(
  idLocal: string,
): Promise<{ ok: true; fichaId: string | null } | { ok: false; error: string }> {
  const ficha = await obtenerPendientePlantilla(idLocal);
  if (!ficha) return { ok: false, error: 'La ficha ya no está en este dispositivo.' };

  try {
    let fichaIdCreada = ficha.fichaIdServidor ?? null;
    if (!fichaIdCreada) {
      // El id local no existe en la BD: mandarlo haría que el backend intentara
      // actualizar una ficha inexistente. Se quita para que cree una nueva. Un
      // `fichaId` real (borrador del servidor editado sin red) sí se conserva.
      const { fichaId, ...resto } = ficha.dto as { fichaId?: unknown };
      const cuerpo = !fichaId || esIdLocal(fichaId as string) ? resto : ficha.dto;
      // 409: la misma subida quedó en vuelo en el servidor (p. ej. se recargó la
      // página a mitad); al terminar, el reintento recibe su respuesta.
      const res = await reintentarSiEnCurso(() =>
        apiFetch<{ fichaId?: string; id?: string }>(ficha.endpoint, {
          method: 'POST',
          body: { ...cuerpo, accion: 'borrador' },
          headers: { 'Idempotency-Key': `${idLocal}:ficha` },
        }),
      );
      fichaIdCreada = res?.fichaId ?? res?.id ?? null;
      if (fichaIdCreada) {
        ficha.fichaIdServidor = fichaIdCreada;
        await escribirPendientePlantilla(ficha);
        try {
          await apiFetch(`/monitoreo/fichas/${fichaIdCreada}/marcar-origen-offline`, {
            method: 'PATCH',
          });
        } catch {
          /* el origen offline es solo informativo en la UI */
        }
      }
    }

    if (fichaIdCreada) {
      const subidas = new Set(ficha.fotosSubidas ?? []);
      for (const [i, foto] of ficha.fotos.entries()) {
        if (subidas.has(i)) continue;
        const form = new FormData();
        const blob = dataUrlABlob(foto.dataUrl);
        form.append('foto', blob, nombreArchivoFoto(foto.nombre, blob));
        // La etiqueta original viaja aparte: identifica el campo de la ficha.
        form.append('fotoNombre', foto.nombre);
        try {
          await reintentarSiEnCurso(() =>
            apiFetch(`/monitoreo/fichas/${fichaIdCreada}/fotos`, {
              method: 'POST',
              body: form,
              isFormData: true,
              headers: { 'Idempotency-Key': `${idLocal}:foto:${i}` },
            }),
          );
        } catch (e) {
          const detalle = e instanceof Error ? e.message : 'error desconocido';
          throw Object.assign(new Error(`La ficha ya está en el servidor, pero falló la foto "${foto.nombre}": ${detalle}`), {
            causa: e,
          });
        }
        subidas.add(i);
        ficha.fotosSubidas = [...subidas];
        await escribirPendientePlantilla(ficha);
      }
    }

    await eliminarPendientePlantilla(idLocal);
    return { ok: true, fichaId: fichaIdCreada };
  } catch (e) {
    const mensaje = e instanceof Error ? e.message : 'No se pudo subir la ficha.';
    const causa = (e as { causa?: unknown }).causa ?? e;
    try {
      await escribirPendientePlantilla({ ...ficha, ultimoError: mensaje, rechazada: esRechazoPermanente(causa) });
    } catch {
      /* el error se informa igual */
    }
    return { ok: false, error: mensaje };
  }
}

let subiendoEnEstaPestana = false;

/**
 * Sube la cola, una por una (secuencial: el backend genera el código de
 * cadena por orden de llegada y en paralelo se pisarían). Las que fallan se
 * quedan encoladas, así que es seguro llamarla de más.
 *
 * `automatica: true` (subida en segundo plano al volver la red) se salta las
 * que el servidor ya rechazó por sus datos: esperan a que el monitorista las
 * corrija o las suba a mano desde el panel.
 *
 * Un candado entre pestañas evita que dos pestañas suban la misma ficha.
 */
export async function sincronizarPendientesPlantilla(
  opciones: { automatica?: boolean } = {},
): Promise<{ subidas: number; fallidas: number }> {
  const vacio = { subidas: 0, fallidas: 0 };
  if (subiendoEnEstaPestana) return vacio;
  subiendoEnEstaPestana = true;
  try {
    const tarea = async () => {
      const metas = (await listarMetaOffline(COLECCION_PLANTILLA)).filter(
        (m) => !opciones.automatica || m.meta.rechazada !== true,
      );
      let subidas = 0;
      let fallidas = 0;
      for (const { id } of metas) {
        const res = await sincronizarPendientePlantilla(id);
        if (res.ok) subidas++;
        else fallidas++;
      }
      return { subidas, fallidas };
    };
    await asegurarMigracionPlantilla();
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    const resultado = locks
      ? await locks.request('sigma-sync-campo-cv', { ifAvailable: true }, async (lock) => (lock ? tarea() : vacio))
      : await tarea();
    notificarCambio();
    return resultado;
  } finally {
    subiendoEnEstaPestana = false;
  }
}
