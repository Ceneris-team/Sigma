/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- script de QA: las filas de `postgres` y de drizzle.execute llegan como `any`. */
/**
 * HT-21 · SIG-260: una consulta sin contexto de tenant devuelve 0 filas.
 *
 * Requiere 0127 y 0128 aplicadas y sigma_app con login (npm run db:rol-app).
 * No deja cambios: solo lee, y toda escritura de prueba va en una transacción
 * que se revierte. Se puede correr contra la base local con datos reales.
 *
 *   npm run test:ht21
 *
 * Conexiones (en este orden):
 *   - dueño de las tablas: HT21_ADMIN_DATABASE_URL, DATABASE_URL_ADMIN o DATABASE_URL
 *   - aplicación: HT21_APP_DATABASE_URL, o la del dueño con usuario sigma_app y
 *     la clave de SIGMA_APP_DB_PASSWORD
 *
 * Qué comprueba, sobre TODAS las tablas con tenant_id y sus vistas dependientes:
 *   1. sigma_app no es superusuario, no tiene BYPASSRLS y no es dueño de tablas.
 *   2. RLS y las políticas de 0127/0128 están en cada tabla.
 *   3. Sin contexto, 0 filas: por una conexión directa sin el envoltorio del
 *      backend, por el pool de pg (PoolRls) y por el de postgres-js, también
 *      después de que la misma conexión atendiera a un tenant o a plataforma.
 *   4. Controles positivos, para que el 0 no se deba a permisos rotos: con el
 *      tenant se ven exactamente sus filas y con plataforma, todas.
 *   5. Sin contexto tampoco se escribe: UPDATE y DELETE afectan 0 filas y un
 *      INSERT se rechaza.
 *   6. Un tenant que no es UUID da error en vez de devolver filas.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import * as dotenv from 'dotenv';
import postgres from 'postgres';
import { sql } from 'drizzle-orm';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { drizzle as drizzleJs } from 'drizzle-orm/postgres-js';
import { PoolRls, postgresJsConRls } from '../src/db/pools-rls';
import { comoPlataforma } from '../src/db/contexto-rls';
import { programaContextoStorage } from '../src/common/programa-contexto';
import { listarVistasTenant, verificarRls } from './verificar-organizaciones';

type Ejecutable = {
  execute: (q: ReturnType<typeof sql>) => Promise<unknown>;
};

function urls() {
  dotenv.config({ path: join(__dirname, '..', '.env'), quiet: true });
  const admin =
    process.env.HT21_ADMIN_DATABASE_URL ||
    process.env.DATABASE_URL_ADMIN ||
    process.env.DATABASE_URL;
  if (!admin) throw new Error('Falta la URL del dueño de las tablas.');
  let app = process.env.HT21_APP_DATABASE_URL;
  if (!app) {
    const clave = process.env.SIGMA_APP_DB_PASSWORD;
    if (!clave)
      throw new Error(
        'Falta HT21_APP_DATABASE_URL o SIGMA_APP_DB_PASSWORD (ver npm run db:rol-app).',
      );
    const u = new URL(admin);
    u.username = 'sigma_app';
    u.password = encodeURIComponent(clave);
    app = u.toString();
  }
  if (new URL(app).username !== 'sigma_app')
    throw new Error('La conexión de aplicación debe ser sigma_app.');
  return { admin, app };
}

const filas = (r: unknown): any[] =>
  Array.isArray(r) ? r : (r as { rows: any[] }).rows;

async function contar(db: Ejecutable, tabla: string): Promise<number> {
  const r = await db.execute(
    sql.raw(`SELECT count(*)::int AS n FROM "${tabla}"`),
  );
  return filas(r)[0].n as number;
}

async function main() {
  const { admin: urlAdmin, app: urlApp } = urls();
  const admin = postgres(urlAdmin, { max: 1, onnotice: () => {} });
  const directa = postgres(urlApp, { max: 1, onnotice: () => {} });
  const pool = new PoolRls({ connectionString: urlApp, max: 1 });
  const rawJs = postgres(urlApp, { max: 1, onnotice: () => {} });
  const clientes = {
    'pool pg (PoolRls)': drizzlePg(pool) as unknown as Ejecutable,
    'pool postgres-js': drizzleJs({
      client: postgresJsConRls(rawJs),
    }) as unknown as Ejecutable,
  };
  let comprobaciones = 0;
  const ok = (detalle: string) => {
    comprobaciones++;
    console.log(`OK ${String(comprobaciones).padStart(2)}: ${detalle}`);
  };

  try {
    // 1. Rol de la aplicación (CA-2)
    const [rol] = await directa`
      SELECT current_user AS usuario, r.rolsuper, r.rolbypassrls,
             (SELECT count(*)::int FROM pg_class c WHERE c.relowner = r.oid) AS propios
        FROM pg_roles r WHERE r.rolname = current_user`;
    assert.equal(rol.usuario, 'sigma_app');
    assert.equal(rol.rolsuper, false, 'sigma_app es superusuario');
    assert.equal(rol.rolbypassrls, false, 'sigma_app tiene BYPASSRLS');
    assert.equal(rol.propios, 0, 'sigma_app es dueño de objetos');
    ok('sigma_app: sin superusuario, sin BYPASSRLS, sin tablas propias');

    // 2. Políticas (CA-1)
    const errores = await verificarRls(admin);
    assert.deepEqual(errores, [], errores.join('\n'));
    const tablas = (
      await admin<{ t: string }[]>`
        SELECT c.relname AS t FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
          JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
         WHERE c.relkind IN ('r', 'p') ORDER BY 1`
    ).map((f) => f.t);
    ok(`RLS y políticas en las ${tablas.length} tablas con tenant_id`);
    const vistas = (await listarVistasTenant(admin)).map((v) => v.vista);
    const relaciones = [...tablas, ...vistas];

    // Línea base con el dueño: filas totales y del tenant con más datos.
    const totales: Record<string, number> = {};
    const porTenant: Record<string, Record<string, number>> = {};
    for (const t of tablas) {
      const r = await admin.unsafe(
        `SELECT tenant_id::text AS tenant, count(*)::int AS n FROM "${t}" GROUP BY 1`,
      );
      totales[t] = r.reduce((s, f) => s + (f.n as number), 0);
      for (const f of r) (porTenant[f.tenant] ??= {})[t] = f.n;
    }
    const conDatos = tablas.filter((t) => totales[t] > 0);
    const filasTotales = conDatos.reduce((s, t) => s + totales[t], 0);
    assert.ok(
      conDatos.length > 0,
      'La base no tiene datos: el 0 no probaría nada.',
    );
    const [tenant] = Object.entries(porTenant).sort(
      (a, b) => Object.keys(b[1]).length - Object.keys(a[1]).length,
    )[0];
    const ctx = {
      id: tenant,
      codigo: 'QA-HT21',
      esDemo: false,
      plantillaCodigo: null,
    };
    for (const v of vistas) {
      const [total] = await admin.unsafe(
        `SELECT count(*)::int AS n FROM "${v}"`,
      );
      totales[v] = total.n;
    }
    // La vista reportada no expone tenant_id: programa_id identifica su organización.
    if (vistas.includes('retencion_recursos_vivos')) {
      const [r] =
        await admin`SELECT count(*)::int AS n FROM retencion_recursos_vivos
                              WHERE programa_id = ${tenant}::uuid`;
      porTenant[tenant].retencion_recursos_vivos = r.n;
    }
    console.log(
      `   Base: ${filasTotales} filas en ${conDatos.length} de ${tablas.length} tablas; control con el tenant ${tenant}.`,
    );

    // 3. Sin contexto: conexión directa, sin el envoltorio del backend (CA-3)
    for (const t of relaciones) {
      const [r] = await directa.unsafe(`SELECT count(*)::int AS n FROM "${t}"`);
      assert.equal(
        r.n,
        0,
        `${t}: ${r.n} filas sin contexto (conexión directa)`,
      );
    }
    ok(
      `conexión directa de sigma_app sin contexto: 0 filas en ${tablas.length} tablas y ${vistas.length} vistas`,
    );

    for (const [nombre, db] of Object.entries(clientes)) {
      const sinContexto = async (momento: string) => {
        for (const t of relaciones)
          assert.equal(
            await contar(db, t),
            0,
            `${t}: filas sin contexto (${nombre}, ${momento})`,
          );
        ok(
          `${nombre} sin contexto ${momento}: 0 filas en ${tablas.length} tablas y ${vistas.length} vistas`,
        );
      };
      await sinContexto('al empezar');

      // 4. Controles positivos sobre la MISMA conexión física (pool de 1)
      await programaContextoStorage.run(ctx, async () => {
        for (const t of [
          ...tablas,
          ...vistas.filter((v) => v === 'retencion_recursos_vivos'),
        ])
          assert.equal(
            await contar(db, t),
            porTenant[tenant][t] ?? 0,
            `${t}: filas del tenant (${nombre})`,
          );
      });
      ok(`${nombre} con tenant: exactamente sus filas`);
      await sinContexto('después de atender a un tenant');

      await comoPlataforma('QA HT-21', async () => {
        for (const t of relaciones)
          assert.equal(
            await contar(db, t),
            totales[t],
            `${t}: total con plataforma (${nombre})`,
          );
      });
      ok(`${nombre} con plataforma: todas las filas (${filasTotales})`);
      await sinContexto('después de plataforma');
    }

    // 5. Sin contexto tampoco se escribe (todo se revierte)
    const tablaEscritura = conDatos.includes('clientes')
      ? 'clientes'
      : conDatos[0];
    let actualizadas = -1;
    let borradas = -1;
    await directa
      .begin(async (tx) => {
        actualizadas = (
          await tx.unsafe(
            `UPDATE "${tablaEscritura}" SET tenant_id = tenant_id`,
          )
        ).count;
        borradas = (await tx.unsafe(`DELETE FROM "${tablaEscritura}"`)).count;
        throw new Error('revertir');
      })
      .catch((e: Error) => {
        if (e.message !== 'revertir') throw e;
      });
    assert.equal(
      actualizadas,
      0,
      `UPDATE sin contexto afectó ${actualizadas} filas`,
    );
    assert.equal(borradas, 0, `DELETE sin contexto afectó ${borradas} filas`);
    ok(`sin contexto, UPDATE y DELETE sobre ${tablaEscritura} afectan 0 filas`);

    const [programa] =
      await admin`SELECT id FROM programas WHERE id = ${tenant}::uuid`;
    if (programa) {
      let codigo = '';
      await directa
        .begin(async (tx) => {
          await tx`INSERT INTO clientes (razon_social, programa_id, tenant_id)
                   VALUES ('QA HT-21 sin contexto', ${tenant}::uuid, ${tenant}::uuid)`;
          throw new Error('se insertó');
        })
        .catch((e: { code?: string; message: string }) => {
          codigo = e.code ?? e.message;
        });
      assert.ok(
        ['42501', '23503'].includes(codigo),
        `INSERT sin contexto: ${codigo}`,
      );
      ok(
        `sin contexto, INSERT rechazado (${codigo === '42501' ? 'política RLS' : 'el trigger de HT-20 no ve al padre'})`,
      );
    }

    // 6. Valor que no es UUID
    await assert.rejects(
      directa.begin(async (tx) => {
        await tx`SELECT set_config('app.tenant_id', 'no-es-uuid', true)`;
        await tx.unsafe(`SELECT count(*) FROM "${tablas[0]}"`);
      }),
      (e: { code?: string }) => e.code === '22P02',
    );
    ok('app.tenant_id que no es UUID: error 22P02, no filas');

    const [residuo] = await admin`
      SELECT count(*)::int AS n FROM clientes WHERE razon_social LIKE 'QA HT-21%'`;
    assert.equal(residuo.n, 0);
    console.log(
      `\nHT-21 OK: ${comprobaciones} comprobaciones; sin contexto, 0 de ${filasTotales} filas.`,
    );
  } finally {
    await Promise.allSettled([
      admin.end(),
      directa.end(),
      pool.end(),
      rawJs.end(),
    ]);
  }
}

main().catch((e: Error) => {
  console.error(`HT-21 FALLA: ${e.message}`);
  process.exitCode = 1;
});
