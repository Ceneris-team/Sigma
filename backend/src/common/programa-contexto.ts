/**
 * Contexto de programa (espacio) de una petición y regla de aislamiento de
 * los entornos DEMO. Ver migración 0073_programas_demo_tenancy.sql.
 *
 * Cómo se resuelve el contexto (ProgramaContextoMiddleware):
 *   0. Sin JWT válido → `null` directamente, y el header NI SE MIRA. Esto
 *      cambió al cerrar los endpoints públicos: antes una petición sin sesión
 *      podía elegir de qué cliente leer mandando `X-Programa` a mano, que con
 *      150 endpoints abiertos equivalía a un selector de tenant sin llave.
 *   1. Si el JWT trae `programaId` (usuario de SM, CV o de un demo), manda ese.
 *      Un usuario nunca puede salirse de su programa por header.
 *   2. Si no (owner, que cambia de espacio desde el selector, o usuario sin
 *      programa propio), se lee el header `X-Programa` con el CÓDIGO del
 *      espacio que el frontend tiene abierto.
 *   3. Sin ninguno de los dos → `null`: comportamiento histórico (plataforma
 *      compartida SM/CV).
 *
 * Regla "los demos son islas" (`filtroPrograma`):
 *   * Contexto demo   → solo filas con `programa_id = demo.id`.
 *   * Cualquier otro  → filas con `programa_id IS NULL` (catálogo compartido) o
 *                       cuyo programa NO sea demo. Así SM y CV siguen viendo
 *                       exactamente lo mismo que antes de 0073, y nada de lo
 *                       que se cree dentro de un demo se cuela fuera.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { eq, sql, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';

export interface ProgramaContexto {
  id: string;
  codigo: string;
  esDemo: boolean;
  /** Código del programa que el demo replica ('SM' | 'CV'); null si no es demo. */
  plantillaCodigo: string | null;
}

/** Header que manda el frontend con el código del espacio activo (solo lo respeta el owner). */
export const HEADER_PROGRAMA = 'x-programa';

/** Clave donde el middleware deja el contexto resuelto en el `request` de Express. */
export const REQUEST_PROGRAMA_KEY = 'programa';

/**
 * Almacén por petición (AsyncLocalStorage): el middleware lo inicia y
 * cualquier servicio, a cualquier profundidad, lo consulta con
 * `programaActual()` sin tener que enhebrar el contexto por parámetros.
 */
export const programaContextoStorage = new AsyncLocalStorage<ProgramaContexto | null>();

/** Contexto de programa de la petición en curso (null = compartido / sin petición). */
export function programaActual(): ProgramaContexto | null {
  return programaContextoStorage.getStore() ?? null;
}

/**
 * Condición SQL para una columna `programa_id` según el contexto. Úsala en
 * TODA consulta que liste un catálogo o entidad con `programa_id`.
 */
export function filtroPrograma(
  columna: PgColumn,
  ctx: ProgramaContexto | null | undefined = programaActual(),
): SQL {
  if (ctx?.esDemo) return eq(columna, ctx.id);
  return sql`(${columna} IS NULL OR ${columna} NOT IN (SELECT id FROM programas WHERE es_demo = TRUE))`;
}

/**
 * Valor de `programa_id` para una fila nueva: el id del demo cuando se está
 * dentro de uno, `null` (compartido) en el resto de casos. Mantiene intacto el
 * comportamiento de SM/CV, cuyas filas históricas también son `null`.
 */
export function programaIdParaNuevo(
  ctx: ProgramaContexto | null | undefined = programaActual(),
): string | null {
  return ctx?.esDemo ? ctx.id : null;
}

/**
 * Código de programa "efectivo" para las pantallas que hoy discriminan por
 * código (`?catalogo=SM`, dashboards de CV…): un demo se comporta como su
 * plantilla. Devuelve el código tal cual para SM/CV y `null` sin contexto.
 */
export function codigoPlantilla(
  ctx: ProgramaContexto | null | undefined = programaActual(),
): string | null {
  if (!ctx) return null;
  return ctx.esDemo ? (ctx.plantillaCodigo ?? ctx.codigo) : ctx.codigo;
}

/**
 * Código de programa "efectivo" para las consultas que reciben el código por
 * la RUTA (`?programa=CV`, `eq(programas.codigo, 'CV')`…). Dentro de un demo
 * cuya plantilla es ese código, el código pasa a ser el del demo: así las
 * pantallas de CV/SM, que llevan el código cableado, ven la isla del demo y no
 * la del programa real.
 */
export function codigoProgramaEfectivo(
  codigo: string,
  ctx: ProgramaContexto | null | undefined = programaActual(),
): string {
  const limpio = codigo.trim().toUpperCase();
  if (ctx?.esDemo && (ctx.plantillaCodigo ?? '').toUpperCase() === limpio) return ctx.codigo;
  return limpio;
}

/**
 * Condición para columnas `proyecto_id` (fichas, cadenas, asignaciones…): el
 * proyecto debe pertenecer al programa del contexto, con la misma regla de
 * islas que `filtroPrograma`. Evita tener que unir `proyectos` en cada lista.
 */
export function proyectoDelPrograma(
  columnaProyectoId: PgColumn,
  ctx: ProgramaContexto | null | undefined = programaActual(),
): SQL {
  if (ctx?.esDemo) {
    return sql`${columnaProyectoId} IN (SELECT id FROM proyectos WHERE programa_id = ${ctx.id})`;
  }
  return sql`${columnaProyectoId} NOT IN (SELECT p.id FROM proyectos p JOIN programas g ON g.id = p.programa_id WHERE g.es_demo = TRUE)`;
}
