/**
 * Muro por programa de la tabla `personal`.
 *
 * Esta tabla no pasa por `filtroPrograma` porque su columna es
 * `programa_origen_id` y ahí el null NO significa "compartido": significa "es
 * del programa dueño de la planilla histórica" (`programas.personal_sin_programa`,
 * 0102), que entró por Excel antes de que existieran los programas. Por eso el
 * muro compara con un `coalesce`.
 *
 * Está fuera del servicio para poder probarlo sin base de datos.
 */
import { eq, sql, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';

import { tenancyEstricta, type ProgramaContexto } from '../../common/programa-contexto';

export interface EntradaMuroPersonal {
  /** Columna `personal.programa_origen_id`. */
  columna: PgColumn;
  /** `programa_id` del usuario que pregunta, tal como viene en su JWT. */
  actorProgramaId: string | null | undefined;
  /** Contexto de la petición (`programaActual()`): para el owner, el del header. */
  ctx: ProgramaContexto | null | undefined;
  /** Id del programa dueño de la planilla histórica, con el que se equipara el null. */
  idProgramaPersonalHistorico: string | null;
}

/**
 * Condición para listar `personal`.
 *
 * Con `TENANCY_ESTRICTA` el muro es el programa de la petición, venga del JWT o
 * de la cabecera: el owner dentro del espacio de un programa ve el personal de
 * ese programa y nada más. Sin contexto no devuelve nada, igual que
 * `filtroPrograma`.
 *
 * Con la bandera apagada se mantiene el comportamiento histórico: quien tiene
 * programa propio ve el suyo, un demo ve su isla, y el owner los ve todos
 * menos los de los demos.
 */
export function muroPersonal({ columna, actorProgramaId, ctx, idProgramaPersonalHistorico }: EntradaMuroPersonal): SQL {
  const propio = (programaId: string): SQL =>
    idProgramaPersonalHistorico
      ? sql`coalesce(${columna}, ${idProgramaPersonalHistorico}) = ${programaId}`
      : eq(columna, programaId);

  if (tenancyEstricta()) {
    const programaMuro = actorProgramaId ?? ctx?.id ?? null;
    if (!programaMuro) return sql`FALSE`;
    return propio(programaMuro);
  }

  const programaMuro = actorProgramaId ?? (ctx?.esDemo ? ctx.id : null);
  if (programaMuro) return propio(programaMuro);
  return sql`(${columna} IS NULL OR ${columna} NOT IN (SELECT id FROM programas WHERE es_demo = TRUE))`;
}
