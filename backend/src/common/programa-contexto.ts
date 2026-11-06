/** HT-20: toda fila de negocio tiene una organización; sin contexto se falla cerrado. */
import { AsyncLocalStorage } from 'node:async_hooks';
import { eq, sql, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';

export interface ProgramaContexto {
  id: string;
  codigo: string;
  esDemo: boolean;
  /** Código del programa que el demo replica; null si no es demo. */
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
export const programaContextoStorage =
  new AsyncLocalStorage<ProgramaContexto | null>();

/** HT-20: toda fila de negocio tiene una organización; sin contexto se falla cerrado. */
export function programaActual(): ProgramaContexto | null {
  return programaContextoStorage.getStore() ?? null;
}

/** HT-20: toda fila de negocio tiene una organización; sin contexto se falla cerrado. */
export function tenancyEstricta(): boolean {
  return true;
}

/**
 * Condición SQL para una columna `programa_id` según el contexto. Úsala en
 * TODA consulta que liste un catálogo o entidad con `programa_id`.
 */
export function filtroPrograma(
  columna: PgColumn,
  ctx: ProgramaContexto | null | undefined = programaActual(),
): SQL {
  return ctx ? eq(columna, ctx.id) : sql`FALSE`;
}

/**
 * "Pertenece al programa de la petición", sobre una columna de id de programa.
 * Es lo que antes se escribía como `programas.codigo = <cliente>` en las
 * pantallas de un solo programa (bandejas, base de datos, padrón): ahora cada
 * espacio ve lo suyo. Sin contexto no devuelve nada (falla cerrado).
 */
export function esProgramaDeLaPeticion(
  columnaProgramaId: PgColumn,
  ctx: ProgramaContexto | null | undefined = programaActual(),
): SQL {
  return ctx ? eq(columnaProgramaId, ctx.id) : sql`FALSE`;
}

/** HT-20: toda fila de negocio tiene una organización; sin contexto se falla cerrado. */
export function programaIdParaNuevo(
  ctx: ProgramaContexto | null | undefined = programaActual(),
): string {
  if (!ctx)
    throw new Error(
      'No se pudo resolver la organización de la petición. Revisa la cabecera X-Programa.',
    );
  return ctx.id;
}

/**
 * Código de programa "efectivo" para las consultas que reciben el código por
 * la RUTA (`?programa=<código>`, `/proyectos/programa/:codigo`). Dentro de un
 * demo, pedir el código de su plantilla devuelve el del demo: un cliente viejo
 * que todavía mande el código de la plantilla ve la isla del demo y no los
 * datos del programa real. Con el código del propio espacio es la identidad.
 */
export function codigoProgramaEfectivo(
  codigo: string,
  ctx: ProgramaContexto | null | undefined = programaActual(),
): string {
  const limpio = codigo.trim().toUpperCase();
  if (ctx?.esDemo && (ctx.plantillaCodigo ?? '').toUpperCase() === limpio)
    return ctx.codigo;
  return limpio;
}

/** HT-20: toda fila de negocio tiene una organización; sin contexto se falla cerrado. */
export function proyectoDelPrograma(
  columnaProyectoId: PgColumn,
  ctx: ProgramaContexto | null | undefined = programaActual(),
): SQL {
  if (!ctx) return sql`FALSE`;
  return sql`${columnaProyectoId} IN (SELECT id FROM proyectos WHERE tenant_id = ${ctx.id})`;
}
