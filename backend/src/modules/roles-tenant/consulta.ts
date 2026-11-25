import type { SQL } from 'drizzle-orm';
import type { Db } from '../../db/client';
/** El API usa postgres-js y autenticación usa node-postgres. */
export async function consultar<
  T extends Record<string, unknown> = Record<string, unknown>,
>(e: Pick<Db, 'execute'>, consulta: SQL): Promise<{ rows: T[] }> {
  const r = await e.execute(consulta);
  return { rows: (Array.isArray(r) ? r : r.rows) as T[] };
}
