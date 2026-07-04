// Login offline: permite entrar sin backend SOLO si esta cuenta ya inició
// sesión con éxito al menos una vez en este dispositivo (el backend validó
// la contraseña real contra la BD). Nunca se guarda la contraseña en texto
// plano — solo un hash PBKDF2 con salt propio por cuenta y dispositivo.
//
// Al recuperar conexión, `authService.verifySession()` vuelve a llamar a
// `/auth/me`; si la cookie real no existe (login offline no la emite), el
// backend responde 401 y la sesión local se invalida — así una sesión
// offline nunca queda "confiando" indefinidamente sin volver a validarse.

import type { PermisosMap, UsuarioAuth } from '@/types/auth.types';

const OFFLINE_AUTH_KEY = 'sigma_offline_auth_v1';
const PBKDF2_ITERATIONS = 150_000;
const HASH_ALGO = 'SHA-256';
const KEY_LENGTH_BITS = 256;
const SALT_BYTES = 16;

interface OfflineAuthEntry {
  salt: string;
  hash: string;
  usuario: UsuarioAuth;
  permisos: PermisosMap;
  guardadoEn: string;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
  }
  return bytes;
}

function randomSaltHex(): string {
  const bytes = new Uint8Array(SALT_BYTES);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

async function derivarHash(password: string, saltHex: string): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: hexToBytes(saltHex) as BufferSource, iterations: PBKDF2_ITERATIONS, hash: HASH_ALGO },
    keyMaterial,
    KEY_LENGTH_BITS,
  );
  return bytesToHex(new Uint8Array(bits));
}

function soportaCryptoSubtle(): boolean {
  return typeof window !== 'undefined' && !!window.crypto?.subtle;
}

function leerCacheOffline(): Record<string, OfflineAuthEntry> {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(localStorage.getItem(OFFLINE_AUTH_KEY) ?? '{}') as Record<string, OfflineAuthEntry>;
  } catch {
    return {};
  }
}

function escribirCacheOffline(map: Record<string, OfflineAuthEntry>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(OFFLINE_AUTH_KEY, JSON.stringify(map));
  } catch {
    /* cuota excedida / modo privado: sin caché offline para esta cuenta */
  }
}

/** Llamar tras un login ONLINE exitoso: guarda un hash local (nunca la
 *  contraseña) para que esta cuenta pueda entrar offline en este dispositivo. */
export async function cachearCredencialOffline(
  email: string,
  password: string,
  usuario: UsuarioAuth,
  permisos: PermisosMap,
): Promise<void> {
  if (!soportaCryptoSubtle()) return;
  try {
    const salt = randomSaltHex();
    const hash = await derivarHash(password, salt);
    const map = leerCacheOffline();
    map[email.trim().toLowerCase()] = {
      salt,
      hash,
      usuario,
      permisos,
      guardadoEn: new Date().toISOString(),
    };
    escribirCacheOffline(map);
  } catch {
    /* si Web Crypto falla, esta cuenta simplemente no tendrá login offline */
  }
}

/** Verifica email+contraseña contra el hash guardado localmente.
 *  Devuelve null si no hay caché para esta cuenta en este dispositivo o si
 *  la contraseña no coincide (sin distinguir cuál de los dos casos, para no
 *  filtrar qué cuentas se loguearon antes en este dispositivo). */
export async function verificarCredencialOffline(
  email: string,
  password: string,
): Promise<{ usuario: UsuarioAuth; permisos: PermisosMap } | null> {
  if (!soportaCryptoSubtle()) return null;
  const entry = leerCacheOffline()[email.trim().toLowerCase()];
  if (!entry) return null;
  try {
    const hash = await derivarHash(password, entry.salt);
    if (hash !== entry.hash) return null;
    return { usuario: entry.usuario, permisos: entry.permisos };
  } catch {
    return null;
  }
}
