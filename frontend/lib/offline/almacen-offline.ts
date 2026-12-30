'use client';

/**
 * HU-27: almacén del modo offline — IndexedDB con cada registro cifrado.
 *
 * Reemplaza a `localStorage` para las fichas capturadas sin conexión (las dos
 * colas: pdf_descriptor en `campo-offline.ts` y excel_plantilla en `plantilla-offline.ts`):
 *  - `localStorage` guarda texto plano legible desde DevTools y da ~5 MB en
 *    total: 3-4 fotos de cámara bastaban para que la escritura fallara.
 *  - IndexedDB admite cientos de MB, es asíncrono (no congela la pantalla al
 *    escribir fotos) y sobrevive al cierre de la app igual que localStorage.
 *
 * Cada registro guarda:
 *  - `meta`: unos pocos campos NO sensibles (espacio, estado de envío) en claro,
 *    para contar y filtrar sin descifrar todo;
 *  - `iv` + `datos`: la ficha completa (datos, fotos, firmas) cifrada con
 *    AES-GCM (ver `cifrado.ts`).
 *
 * Si el navegador no ofrece IndexedDB o WebCrypto (p. ej. la app servida por
 * http:// fuera de localhost, donde `crypto.subtle` no existe) el guardado
 * FALLA con un mensaje claro: no se cae a guardar en texto plano.
 */

import { cifradoDisponible, cifrarJson, descifrarJson, generarLlave } from './cifrado';

const NOMBRE_DB = 'sigma-offline';
const VERSION_DB = 1;
const STORE_REGISTROS = 'registros';
const STORE_LLAVES = 'llaves';
const NOMBRE_LLAVE = 'principal';

/** Avisa a la pestaña actual de que algo cambió en una colección. */
export const EVENTO_ALMACEN_OFFLINE = 'offline:almacen-cambio';
/** Y a las demás pestañas (el evento `storage` no existe para IndexedDB). */
const CANAL_ALMACEN_OFFLINE = 'sigma-offline';

export type MetaRegistro = Record<string, string | number | boolean | null>;

interface RegistroAlmacenado {
  clave: string;
  coleccion: string;
  id: string;
  meta: MetaRegistro;
  iv: Uint8Array<ArrayBuffer>;
  datos: ArrayBuffer;
  actualizadoEn: string;
}

export interface EntradaOffline<T> {
  id: string;
  meta: MetaRegistro;
  valor: T;
}

export class AlmacenOfflineError extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'AlmacenOfflineError';
  }
}

export function almacenOfflineDisponible(): boolean {
  return typeof window !== 'undefined' && typeof indexedDB !== 'undefined' && cifradoDisponible();
}

function noDisponible(): AlmacenOfflineError {
  return new AlmacenOfflineError(
    'Este navegador no permite guardar fichas cifradas en el dispositivo (se necesita IndexedDB y una conexión segura https). ' +
      'La ficha NO se guardó.',
  );
}

function promesa<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function finTransaccion(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('Transacción abortada'));
    tx.onerror = () => reject(tx.error);
  });
}

let dbPromesa: Promise<IDBDatabase> | null = null;

function abrirDb(): Promise<IDBDatabase> {
  if (!almacenOfflineDisponible()) return Promise.reject(noDisponible());
  if (dbPromesa) return dbPromesa;
  dbPromesa = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(NOMBRE_DB, VERSION_DB);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_REGISTROS)) {
        const store = db.createObjectStore(STORE_REGISTROS, { keyPath: 'clave' });
        store.createIndex('coleccion', 'coleccion');
      }
      if (!db.objectStoreNames.contains(STORE_LLAVES)) {
        db.createObjectStore(STORE_LLAVES, { keyPath: 'nombre' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // Otra pestaña con una versión nueva del esquema: soltar la conexión.
      db.onversionchange = () => {
        db.close();
        dbPromesa = null;
      };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new AlmacenOfflineError('Cierre las otras pestañas de SIGMA y reintente.'));
  }).catch((e) => {
    dbPromesa = null;
    throw e;
  });
  return dbPromesa;
}

let llavePromesa: Promise<CryptoKey> | null = null;

/** La llave del dispositivo: se crea la primera vez y después se reutiliza.
 *  Dos pestañas pueden intentar crearla a la vez; `add` deja ganar a una sola
 *  y la otra relee la ganadora. */
function obtenerLlave(): Promise<CryptoKey> {
  if (llavePromesa) return llavePromesa;
  llavePromesa = (async () => {
    const db = await abrirDb();
    const leer = async () =>
      (await promesa(db.transaction(STORE_LLAVES).objectStore(STORE_LLAVES).get(NOMBRE_LLAVE))) as
        | { nombre: string; llave: CryptoKey }
        | undefined;
    const existente = await leer();
    if (existente) return existente.llave;
    const nueva = await generarLlave();
    try {
      const tx = db.transaction(STORE_LLAVES, 'readwrite');
      tx.objectStore(STORE_LLAVES).add({ nombre: NOMBRE_LLAVE, llave: nueva });
      await finTransaccion(tx);
      return nueva;
    } catch {
      const ganadora = await leer();
      if (ganadora) return ganadora.llave;
      throw new AlmacenOfflineError('No se pudo preparar el cifrado del dispositivo.');
    }
  })().catch((e) => {
    llavePromesa = null;
    throw e;
  });
  return llavePromesa;
}

const claveDe = (coleccion: string, id: string) => `${coleccion}:${id}`;

let canal: BroadcastChannel | null = null;
function canalCambios(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  canal ??= new BroadcastChannel(CANAL_ALMACEN_OFFLINE);
  return canal;
}

function notificarCambio(coleccion: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(EVENTO_ALMACEN_OFFLINE, { detail: { coleccion } }));
  canalCambios()?.postMessage({ coleccion });
}

/** Suscribe a cambios de una colección en ESTA y en las demás pestañas. */
export function suscribirCambiosOffline(coleccion: string, alCambiar: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const local = (e: Event) => {
    if ((e as CustomEvent<{ coleccion?: string }>).detail?.coleccion === coleccion) alCambiar();
  };
  const otroCanal = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CANAL_ALMACEN_OFFLINE) : null;
  const remoto = (e: MessageEvent<{ coleccion?: string }>) => {
    if (e.data?.coleccion === coleccion) alCambiar();
  };
  window.addEventListener(EVENTO_ALMACEN_OFFLINE, local);
  otroCanal?.addEventListener('message', remoto);
  return () => {
    window.removeEventListener(EVENTO_ALMACEN_OFFLINE, local);
    otroCanal?.close();
  };
}

function traducirError(e: unknown): AlmacenOfflineError {
  if (e instanceof AlmacenOfflineError) return e;
  if (e instanceof DOMException && e.name === 'QuotaExceededError') {
    return new AlmacenOfflineError(
      'No queda espacio en este dispositivo para guardar la ficha. Sincronice o elimine fichas pendientes y reintente.',
    );
  }
  return new AlmacenOfflineError('No se pudo guardar la ficha en este dispositivo.');
}

/** Guarda (alta o reemplazo) un registro cifrado. Lanza `AlmacenOfflineError`
 *  si no se pudo: el llamador NUNCA debe asumir que quedó guardado. */
export async function guardarOffline<T>(coleccion: string, id: string, valor: T, meta: MetaRegistro = {}): Promise<void> {
  try {
    const [db, llave] = await Promise.all([abrirDb(), obtenerLlave()]);
    const clave = claveDe(coleccion, id);
    const { iv, datos } = await cifrarJson(llave, valor, clave);
    const registro: RegistroAlmacenado = {
      clave,
      coleccion,
      id,
      meta,
      iv,
      datos,
      actualizadoEn: new Date().toISOString(),
    };
    const tx = db.transaction(STORE_REGISTROS, 'readwrite');
    tx.objectStore(STORE_REGISTROS).put(registro);
    await finTransaccion(tx);
  } catch (e) {
    throw traducirError(e);
  }
  notificarCambio(coleccion);
}

/** Cambia solo la parte en claro (`meta`) sin re-cifrar los datos. */
export async function actualizarMetaOffline(coleccion: string, id: string, meta: Partial<MetaRegistro>): Promise<boolean> {
  const db = await abrirDb();
  const tx = db.transaction(STORE_REGISTROS, 'readwrite');
  const store = tx.objectStore(STORE_REGISTROS);
  const actual = (await promesa(store.get(claveDe(coleccion, id)))) as RegistroAlmacenado | undefined;
  if (!actual) return false;
  store.put({ ...actual, meta: { ...actual.meta, ...meta } as MetaRegistro });
  await finTransaccion(tx);
  notificarCambio(coleccion);
  return true;
}

async function descifrar<T>(registro: RegistroAlmacenado): Promise<EntradaOffline<T> | null> {
  try {
    const llave = await obtenerLlave();
    const valor = await descifrarJson<T>(llave, { iv: registro.iv, datos: registro.datos }, registro.clave);
    return { id: registro.id, meta: registro.meta, valor };
  } catch (e) {
    // No se borra: si la llave se perdió no hay forma de recuperarlo, pero
    // eliminar datos de campo sin que el usuario lo decida es peor.
    console.error(`[offline] No se pudo descifrar ${registro.clave}`, e);
    return null;
  }
}

/** La clave de colección forma parte de la autenticación del registro cifrado. */
export async function migrarColeccionOffline(origen: string, destino: string) {
  for (const anterior of await registrosDe(origen)) {
    const entrada = await descifrar<unknown>(anterior);
    if (!entrada) continue;
    const clave = claveDe(destino, anterior.id);
    const cifrado = await cifrarJson(await obtenerLlave(), entrada.valor, clave);
    const db = await abrirDb();
    const tx = db.transaction(STORE_REGISTROS, 'readwrite');
    const store = tx.objectStore(STORE_REGISTROS);
    const actual = await promesa(store.get(anterior.clave)) as RegistroAlmacenado | undefined;
    if (actual?.actualizadoEn === anterior.actualizadoEn && !(await promesa(store.get(clave)))) {
      store.add({ ...anterior, ...cifrado, clave, coleccion: destino });
      store.delete(anterior.clave);
    }
    await finTransaccion(tx);
  }
}

async function registrosDe(coleccion: string): Promise<RegistroAlmacenado[]> {
  const db = await abrirDb();
  const index = db.transaction(STORE_REGISTROS).objectStore(STORE_REGISTROS).index('coleccion');
  const lista = (await promesa(index.getAll(coleccion))) as RegistroAlmacenado[];
  return lista.sort((a, b) => a.actualizadoEn.localeCompare(b.actualizadoEn));
}

/** Todas las entradas de la colección, descifradas, en orden de guardado. */
export async function listarOffline<T>(coleccion: string): Promise<EntradaOffline<T>[]> {
  if (!almacenOfflineDisponible()) return [];
  const entradas = await Promise.all((await registrosDe(coleccion)).map((r) => descifrar<T>(r)));
  return entradas.filter((e): e is EntradaOffline<T> => e !== null);
}

/** Solo la parte en claro: para contar y filtrar sin descifrar fotos. */
export async function listarMetaOffline(coleccion: string): Promise<{ id: string; meta: MetaRegistro }[]> {
  if (!almacenOfflineDisponible()) return [];
  return (await registrosDe(coleccion)).map((r) => ({ id: r.id, meta: r.meta }));
}

export async function obtenerOffline<T>(coleccion: string, id: string): Promise<EntradaOffline<T> | null> {
  if (!almacenOfflineDisponible()) return null;
  const db = await abrirDb();
  const registro = (await promesa(
    db.transaction(STORE_REGISTROS).objectStore(STORE_REGISTROS).get(claveDe(coleccion, id)),
  )) as RegistroAlmacenado | undefined;
  return registro ? descifrar<T>(registro) : null;
}

export async function eliminarOffline(coleccion: string, id: string): Promise<void> {
  const db = await abrirDb();
  const tx = db.transaction(STORE_REGISTROS, 'readwrite');
  tx.objectStore(STORE_REGISTROS).delete(claveDe(coleccion, id));
  await finTransaccion(tx);
  notificarCambio(coleccion);
}

const migraciones = new Map<string, Promise<void>>();

/**
 * Pasa una cola vieja de `localStorage` (array JSON) a la colección cifrada,
 * una sola vez por pestaña. La clave de localStorage se borra SOLO cuando
 * todos sus elementos quedaron guardados: si algo falla, se reintenta en el
 * próximo acceso y no se pierde nada. Re-guardar el mismo id es idempotente.
 */
export function migrarDesdeLocalStorage<T>(
  claveLocalStorage: string,
  coleccion: string,
  convertir: (item: T, indice: number) => { id: string; valor: unknown; meta: MetaRegistro },
): Promise<void> {
  const previa = migraciones.get(claveLocalStorage);
  if (previa) return previa;
  const tarea = (async () => {
    if (!almacenOfflineDisponible()) return;
    let items: T[];
    try {
      const raw = localStorage.getItem(claveLocalStorage);
      if (!raw) return;
      const parsed = JSON.parse(raw) as unknown;
      items = Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return;
    }
    for (const [i, item] of items.entries()) {
      const { id, valor, meta } = convertir(item, i);
      await guardarOffline(coleccion, id, valor, meta);
    }
    localStorage.removeItem(claveLocalStorage);
  })().catch((e) => {
    migraciones.delete(claveLocalStorage);
    console.error(`[offline] Migración de ${claveLocalStorage} pendiente`, e);
  });
  migraciones.set(claveLocalStorage, tarea);
  return tarea;
}

/**
 * Pide al navegador que no borre este almacenamiento cuando le falte espacio
 * (sin esto, Chrome puede desalojar IndexedDB de un sitio poco visitado). En
 * una PWA instalada suele concederse sin preguntar.
 */
export async function solicitarPersistenciaOffline(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
