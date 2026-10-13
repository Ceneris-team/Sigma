/**
 * Contexto de programa (espacio) de una petición y regla de aislamiento de
 * los entornos DEMO. Ver migración 0073_programas_demo_tenancy.sql.
 *
 * Cómo se resuelve el contexto (ProgramaContextoMiddleware):
 *   0. Sin JWT válido → `null` directamente, y el header NI SE MIRA. Esto
 *      cambió al cerrar los endpoints públicos: antes una petición sin sesión
 *      podía elegir de qué cliente leer mandando `X-Programa` a mano, que con
 *      150 endpoints abiertos equivalía a un selector de tenant sin llave.
 *   1. Si el JWT trae `programaId` (usuario de un programa o de un demo), manda ese.
 *      Un usuario nunca puede salirse de su programa por header.
 *   2. Si no (owner, que cambia de espacio desde el selector, o usuario sin
 *      programa propio), se lee el header `X-Programa` con el CÓDIGO del
 *      espacio que el frontend tiene abierto.
 *   3. Sin ninguno de los dos → `null`: comportamiento histórico (plataforma
 *      compartida entre los programas reales).
 *
 * ## Dos reglas de aislamiento, y una bandera para pasar de una a la otra
 *
 * `TENANCY_ESTRICTA=true` (Fase 1) — cada fila pertenece a UN programa:
 *   * Con contexto → solo filas con `programa_id = ctx.id`. Sin excepciones y
 *     sin trato especial para los demos: un demo es un programa más.
 *   * SIN contexto → NADA. Se falla cerrado a propósito: si no se pudo resolver
 *     de qué espacio es la petición, ningún camino debe devolver datos de un
 *     cliente por descuido. Una pantalla que se quede vacía con la bandera
 *     puesta es una pantalla que no manda `X-Programa`, y eso se arregla ahí.
 *
 * Bandera apagada (comportamiento histórico, "los demos son islas"):
 *   * Contexto demo   → solo filas con `programa_id = demo.id`.
 *   * Cualquier otro  → filas con `programa_id IS NULL` (catálogo compartido) o
 *                       cuyo programa NO sea demo. Todos los programas reales
 *                       ven lo mismo: la única separación real es demo vs no-demo.
 *
 * La bandera existe para poder volver atrás SIN desplegar código si algo se ve
 * mal en producción. Se lee en cada llamada, no al cargar el módulo, para que
 * los tests puedan cambiarla y para que un reinicio baste para revertir.
 */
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
export const programaContextoStorage = new AsyncLocalStorage<ProgramaContexto | null>();

/** Contexto de programa de la petición en curso (null = compartido / sin petición). */
export function programaActual(): ProgramaContexto | null {
  return programaContextoStorage.getStore() ?? null;
}

/**
 * ¿Está activa la tenancy estricta? Se consulta en cada llamada, no se cachea:
 * revertir es reiniciar el proceso con la variable en `false`.
 */
export function tenancyEstricta(): boolean {
  return (process.env.TENANCY_ESTRICTA ?? '').trim().toLowerCase() === 'true';
}

/**
 * Condición SQL para una columna `programa_id` según el contexto. Úsala en
 * TODA consulta que liste un catálogo o entidad con `programa_id`.
 */
export function filtroPrograma(
  columna: PgColumn,
  ctx: ProgramaContexto | null | undefined = programaActual(),
): SQL {
  if (tenancyEstricta()) {
    // Sin contexto no se devuelve nada: ver "fallar cerrado" en la cabecera.
    if (!ctx) return sql`FALSE`;
    return eq(columna, ctx.id);
  }
  if (ctx?.esDemo) return eq(columna, ctx.id);
  return sql`(${columna} IS NULL OR ${columna} NOT IN (SELECT id FROM programas WHERE es_demo = TRUE))`;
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

/**
 * Valor de `programa_id` para una fila nueva: el id del demo cuando se está
 * dentro de uno, `null` (compartido) en el resto de casos. Mantiene intacto el
 * comportamiento de los programas reales, cuyas filas históricas también son `null`.
 */
export function programaIdParaNuevo(
  ctx: ProgramaContexto | null | undefined = programaActual(),
): string | null {
  if (tenancyEstricta()) {
    // Con la tenancy estricta, una fila sin programa es una fila que NADIE va a
    // volver a ver (`filtroPrograma` falla cerrado). Guardarla en silencio sería
    // perder el dato, así que se corta aquí: todos los que llaman a esta función
    // lo hacen desde un servicio dentro de una petición, donde no haber podido
    // resolver el espacio es un error de programación, no un caso de uso.
    if (!ctx) {
      throw new Error(
        'No se pudo resolver el programa de la petición y TENANCY_ESTRICTA está activa: ' +
          'la fila nueva quedaría sin dueño y nadie la volvería a ver. ' +
          'Revisa que el frontend mande la cabecera X-Programa.',
      );
    }
    return ctx.id;
  }
  return ctx?.esDemo ? ctx.id : null;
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
  if (tenancyEstricta()) {
    if (!ctx) return sql`FALSE`;
    return sql`${columnaProyectoId} IN (SELECT id FROM proyectos WHERE programa_id = ${ctx.id})`;
  }
  if (ctx?.esDemo) {
    return sql`${columnaProyectoId} IN (SELECT id FROM proyectos WHERE programa_id = ${ctx.id})`;
  }
  return sql`${columnaProyectoId} NOT IN (SELECT p.id FROM proyectos p JOIN programas g ON g.id = p.programa_id WHERE g.es_demo = TRUE)`;
}
