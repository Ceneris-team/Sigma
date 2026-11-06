/**
 * HU-27: cifrado de lo que el modo offline guarda en el dispositivo.
 *
 * AES-GCM de 256 bits con WebCrypto. La llave se genera en el dispositivo como
 * NO exportable (`extractable: false`): se puede usar para cifrar/descifrar,
 * pero ningún script —ni alguien con DevTools— puede leer sus bytes. Vive en
 * IndexedDB junto a los datos (ver `almacen-offline.ts`); copiar los registros
 * a otro equipo no sirve sin ella.
 *
 * Cada registro lleva su propio IV aleatorio y, como "datos adicionales
 * autenticados", su colección e id: un registro copiado encima de otro no
 * descifra (no se pueden intercambiar fichas entre sí).
 *
 * Este módulo no importa nada del proyecto para poder probarse con `node --test`.
 */

const ALGORITMO = 'AES-GCM';
const BITS_LLAVE = 256;
const BYTES_IV = 12;

export interface Cifrado {
  iv: Uint8Array<ArrayBuffer>;
  datos: ArrayBuffer;
}

export function cifradoDisponible(): boolean {
  return typeof crypto !== 'undefined' && !!crypto.subtle && typeof crypto.getRandomValues === 'function';
}

export function generarLlave(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: ALGORITMO, length: BITS_LLAVE }, false, [
    'encrypt',
    'decrypt',
  ]);
}

function contexto(asociado: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(asociado) as Uint8Array<ArrayBuffer>;
}

export async function cifrarJson(llave: CryptoKey, valor: unknown, asociado: string): Promise<Cifrado> {
  const iv = crypto.getRandomValues(new Uint8Array(BYTES_IV)) as Uint8Array<ArrayBuffer>;
  const plano = new TextEncoder().encode(JSON.stringify(valor));
  const datos = await crypto.subtle.encrypt(
    { name: ALGORITMO, iv, additionalData: contexto(asociado) },
    llave,
    plano,
  );
  return { iv, datos };
}

export async function descifrarJson<T>(llave: CryptoKey, cifrado: Cifrado, asociado: string): Promise<T> {
  const plano = await crypto.subtle.decrypt(
    { name: ALGORITMO, iv: cifrado.iv, additionalData: contexto(asociado) },
    llave,
    cifrado.datos,
  );
  return JSON.parse(new TextDecoder().decode(plano)) as T;
}
