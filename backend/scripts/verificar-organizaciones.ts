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

/** Vistas de public que dependen de tablas tenant, incluso a través de otras vistas. */
export async function listarVistasTenant(sql: postgres.Sql) {
  return sql<{ vista: string; invocador: boolean }[]>`
    WITH RECURSIVE dependientes(oid) AS (
      SELECT c.oid FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
      JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
      WHERE c.relkind IN ('r', 'p')
      UNION
      SELECT r.ev_class FROM dependientes t
      JOIN pg_depend d ON d.refclassid = 'pg_class'::regclass AND d.refobjid = t.oid
      JOIN pg_rewrite r ON d.classid = 'pg_rewrite'::regclass AND r.oid = d.objid
      JOIN pg_class v ON v.oid = r.ev_class AND v.relkind = 'v'
    )
    SELECT c.relname AS vista,
           COALESCE(c.reloptions @> ARRAY['security_invoker=true'], false) AS invocador
    FROM dependientes t JOIN pg_class c ON c.oid = t.oid AND c.relkind = 'v'
    JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
    ORDER BY c.relname`;
}

/**
 * HT-21 (SIG-258): toda tabla base con tenant_id, esté o no en el manifiesto,
 * debe tener RLS activo y la política tenant_aislamiento sobre tenant_id.
 */
export async function verificarRls(sql: postgres.Sql): Promise<string[]> {
  const filas = await sql<
    {
      tabla: string;
      rls: boolean;
      usando: string | null;
      check: string | null;
    }[]
  >`
    SELECT c.relname AS tabla, c.relrowsecurity AS rls, p.qual AS usando, p.with_check AS check
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
      JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
      LEFT JOIN pg_policies p ON p.schemaname = 'public' AND p.tablename = c.relname
                             AND p.policyname = 'tenant_aislamiento'
     WHERE c.relkind IN ('r', 'p')
     ORDER BY c.relname`;
  const errores: string[] = [];
  for (const f of filas) {
    if (!f.rls) errores.push(`${f.tabla}: RLS desactivado`);
    const predicado = 'sigma_tenant_permitido(tenant_id)';
    if (!f.usando?.includes(predicado) || !f.check?.includes(predicado))
      errores.push(
        `${f.tabla}: falta la política tenant_aislamiento (USING y WITH CHECK)`,
      );
  }
  if (!filas.length) errores.push('No hay tablas con tenant_id');
  for (const v of await listarVistasTenant(sql))
    if (!v.invocador)
      errores.push(
        `${v.vista}: vista sobre datos tenant sin security_invoker=true`,
      );

  // SIG-259 (0128): rol de la app sin BYPASSRLS y plataforma por política propia.
  const sinPlataforma = await sql<{ tabla: string }[]>`
    SELECT t.tablename AS tabla FROM pg_policies t
     WHERE t.schemaname = 'public' AND t.policyname = 'tenant_aislamiento'
       AND NOT EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public'
                        AND p.tablename = t.tablename AND p.policyname = 'plataforma_total')`;
  for (const f of sinPlataforma)
    errores.push(`${f.tabla}: falta la política plataforma_total (0128)`);
  const roles = await sql<
    { rolname: string; rolsuper: boolean; rolbypassrls: boolean }[]
  >`SELECT rolname, rolsuper, rolbypassrls FROM pg_roles
     WHERE rolname IN ('sigma_app', 'sigma_plataforma')`;
  if (roles.length < 2)
    errores.push('Faltan los roles sigma_app/sigma_plataforma (0128)');
  for (const r of roles)
    if (r.rolsuper || r.rolbypassrls)
      errores.push(`${r.rolname}: no debe ser superusuario ni tener BYPASSRLS`);
  return errores;
}

async function main() {
  dotenv.config({ path: join(__dirname, '..', '.env'), quiet: true });
  const url = process.env.DATABASE_URL_ADMIN || process.env.DATABASE_URL;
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
      // HT-21: la base real debe tener RLS (0127); test:ht20 usa drizzle-kit push y no lo crea.
      errores.push(...(await verificarRls(tx as unknown as postgres.Sql)));
      if (errores.length) throw new Error(errores.join('\n'));
      console.table(
        await tx`SELECT id, nombre, plan, estado FROM organizaciones ORDER BY nombre`,
      );
      console.log(
        `HT-20 OK: ${TABLAS_NEGOCIO.length} tablas y ${REFERENCIAS_TENANT.length} relaciones verificadas. HT-21 OK: RLS en todas las tablas con tenant_id.`,
      );
    });
  } finally {
    await sql.end();
  }
}

if (require.main === module)
  main().catch((e: Error) => {
    console.error(e.message);
    process.exitCode = 1;
  });
