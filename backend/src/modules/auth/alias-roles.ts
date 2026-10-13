/**
 * Traduce el nombre ANTERIOR de un rol (columna `roles.alias`, 0101) a su
 * nombre vigente. Un JWT emitido antes de un renombrado trae el nombre viejo
 * en `rolNombre`; la estrategia JWT lo pasa por aquí para que los @Roles y las
 * comprobaciones del código, que ya usan el nombre nuevo, lo reconozcan sin
 * obligar a nadie a volver a iniciar sesión.
 *
 * La tabla cambia solo con una migración: se cachea unos minutos en memoria.
 */
import { isNotNull } from 'drizzle-orm';
import { db } from '../../db/client';
import { roles } from '../../db/schema';

const TTL_MS = 5 * 60_000;

let cache: { expira: number; mapa: Map<string, string> } | null = null;
let enCurso: Promise<Map<string, string>> | null = null;

async function cargar(): Promise<Map<string, string>> {
  const filas = await db
    .select({ nombre: roles.nombre, alias: roles.alias })
    .from(roles)
    .where(isNotNull(roles.alias));
  return new Map(filas.map((f) => [f.alias as string, f.nombre]));
}

async function mapaAlias(): Promise<Map<string, string>> {
  if (cache && cache.expira > Date.now()) return cache.mapa;
  enCurso ??= cargar()
    .then((mapa) => {
      cache = { expira: Date.now() + TTL_MS, mapa };
      return mapa;
    })
    .finally(() => {
      enCurso = null;
    });
  return enCurso;
}

/** Nombre vigente del rol; el mismo si no es un alias. */
export async function rolVigente(nombre: string): Promise<string> {
  if (!nombre) return nombre;
  return (await mapaAlias()).get(nombre) ?? nombre;
}

/** Solo para tests. */
export function olvidarAliasRoles(): void {
  cache = null;
}
