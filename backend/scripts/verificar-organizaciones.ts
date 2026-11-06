import postgres from 'postgres';
import * as dotenv from 'dotenv';
import { join } from 'node:path';
import { TABLAS_NEGOCIO, REFERENCIAS_TENANT } from '../src/db/tenant-manifest';

/** Se comparte con QA. Todas las consultas son de solo lectura. */
export async function verificarOrganizaciones(
  sql: postgres.Sql,
): Promise<string[]> {
  const errores: string[] = [];
  for (const tabla of TABLAS_NEGOCIO) {
    const [columna] = await sql`
      SELECT is_nullable FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = ${tabla} AND column_name = 'tenant_id'`;
    if (columna?.is_nullable !== 'NO') {
      errores.push(`${tabla}: falta tenant_id NOT NULL`);
      continue;
    }
    const [indice] = await sql`
      SELECT EXISTS (
        SELECT 1 FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0]
        WHERE i.indrelid = ${tabla}::regclass AND a.attname = 'tenant_id'
          AND i.indisvalid AND i.indpred IS NULL
      ) AS ok`;
    if (!indice.ok)
      errores.push(`${tabla}: falta índice con tenant_id como primera columna`);
    const [huerfanos] = await sql.unsafe(
      `SELECT count(*)::int AS n FROM "${tabla}" h LEFT JOIN organizaciones o ON o.id = h.tenant_id WHERE o.id IS NULL`,
    );
    if (huerfanos.n)
      errores.push(
        `${tabla}: ${huerfanos.n} registros sin organización válida`,
      );
  }
  for (const r of REFERENCIAS_TENANT) {
    const [cruces] = await sql.unsafe(
      `SELECT count(*)::int AS n FROM "${r.table}" h LEFT JOIN "${r.parent}" p ON h."${r.column}" = p."${r.key}" WHERE h."${r.column}" IS NOT NULL AND (p.tenant_id IS NULL OR h.tenant_id <> p.tenant_id)`,
    );
    if (cruces.n)
      errores.push(
        `${r.table}.${r.column}: ${cruces.n} referencias fuera de organización`,
      );
  }
  return errores;
}

async function main() {
  dotenv.config({ path: join(__dirname, '..', '.env'), quiet: true });
  const url = process.env.DATABASE_URL;
  if (!url)
    throw new Error(
      'Falta DATABASE_URL. Usa el mecanismo habitual de secretos del entorno.',
    );
  const sql = postgres(url, { max: 1 });
  try {
    await sql.begin('READ ONLY', async (tx) => {
      const errores = await verificarOrganizaciones(
        tx as unknown as postgres.Sql,
      );
      if (errores.length) throw new Error(errores.join('\n'));
      console.table(
        await tx`SELECT id, nombre, plan, estado FROM organizaciones ORDER BY nombre`,
      );
      console.log(
        `HT-20 OK: ${TABLAS_NEGOCIO.length} tablas y ${REFERENCIAS_TENANT.length} relaciones verificadas.`,
      );
    });
  } finally {
    await sql.end();
  }
}

if (require.main === module)
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
