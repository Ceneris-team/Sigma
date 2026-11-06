import { eq, sql, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import type { ProgramaContexto } from '../../common/programa-contexto';

export interface EntradaMuroPersonal {
  columna: PgColumn;
  actorProgramaId: string | null | undefined;
  ctx: ProgramaContexto | null | undefined;
  /** Compatibilidad de API; el backfill ya asignó el personal histórico. */
  idProgramaPersonalHistorico: string | null;
}

export function muroPersonal({
  columna,
  actorProgramaId,
  ctx,
}: EntradaMuroPersonal): SQL {
  const id = actorProgramaId ?? ctx?.id;
  return id ? eq(columna, id) : sql`FALSE`;
}
