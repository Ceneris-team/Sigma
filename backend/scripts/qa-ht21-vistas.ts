/** DEF-HT21-01: regresión real de la vista y de su detección, con rollback. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import * as dotenv from 'dotenv';
import postgres from 'postgres';
import { listarVistasTenant, verificarRls } from './verificar-organizaciones';

async function main() {
  dotenv.config({ path: join(__dirname, '..', '.env'), quiet: true });
  const url =
    process.env.HT21_ADMIN_DATABASE_URL ||
    process.env.DATABASE_URL_ADMIN ||
    process.env.DATABASE_URL;
  if (!url) throw new Error('Falta la conexión de migraciones para HT-21.');
  const db = postgres(url, { max: 1, onnotice: () => {} });
  const rollback = new Error('rollback HT-21');
  try {
    await db.begin(async (tx) => {
      const sql = tx as unknown as postgres.Sql;
      const vistas = await listarVistasTenant(sql);
      assert.ok(
        vistas.some(
          (v) => v.vista === 'retencion_recursos_vivos' && v.invocador,
        ),
        'Falta aplicar 0135 o falta la vista de retención',
      );
      const base = await tx<{ programa_id: string; n: number }[]>`
        SELECT programa_id::text, count(*)::int AS n FROM retencion_recursos_vivos
        GROUP BY programa_id ORDER BY programa_id`;
      const total = base.reduce((s, r) => s + r.n, 0);
      assert.ok(
        total > 0,
        'Se necesitan recursos reales: una vista vacía no demuestra aislamiento',
      );
      const contar = async () =>
        (await tx`SELECT count(*)::int AS n FROM retencion_recursos_vivos`)[0]
          .n as number;
      await tx`SET LOCAL ROLE sigma_app`;
      await tx`SELECT set_config('app.tenant_id', '', true)`;
      assert.equal(await contar(), 0);
      console.log(`OK: sigma_app sin contexto: 0 de ${total} recursos`);
      for (const r of base) {
        await tx`SELECT set_config('app.tenant_id', ${r.programa_id}, true)`;
        assert.equal(await contar(), r.n);
        const [ajenos] =
          await tx`SELECT count(*)::int AS n FROM retencion_recursos_vivos
                                 WHERE programa_id <> ${r.programa_id}::uuid OR programa_id IS NULL`;
        assert.equal(ajenos.n, 0);
        console.log(`OK: tenant con datos: ${r.n} propios, 0 ajenos`);
      }
      await tx`SELECT set_config('app.tenant_id', ${randomUUID()}, true)`;
      assert.equal(await contar(), 0);
      console.log('OK: tenant sin recursos: 0 filas');
      await tx`SET LOCAL ROLE sigma_plataforma`;
      assert.equal(await contar(), total);
      console.log(`OK: sigma_plataforma: ${total} recursos`);
      await tx`SET LOCAL ROLE sigma_app`;
      await tx`SELECT set_config('app.tenant_id', '', true)`;
      assert.equal(await contar(), 0);
      await tx`RESET ROLE`;

      // El verificador debe detectar también vistas encadenadas sin tenant_id.
      await tx`CREATE VIEW public.ht21_vista_regresion AS SELECT programa_id FROM retencion_recursos_vivos`;
      assert.ok(
        (await verificarRls(sql)).some((e) =>
          e.includes('ht21_vista_regresion'),
        ),
      );
      await tx`ALTER VIEW public.ht21_vista_regresion SET (security_invoker = true)`;
      assert.ok(
        !(await verificarRls(sql)).some((e) =>
          e.includes('ht21_vista_regresion'),
        ),
      );
      console.log(
        'OK: detección de vistas indirectas sin tenant_id y de su corrección',
      );

      await tx`ALTER VIEW retencion_recursos_vivos RESET (security_invoker)`;
      assert.ok(
        (await verificarRls(sql)).some((e) =>
          e.includes('retencion_recursos_vivos'),
        ),
      );
      await tx`SET LOCAL ROLE sigma_app`;
      assert.equal(await contar(), total);
      console.log(
        `OK: control negativo reproduce la fuga original (${total} filas) y el verificador la detecta`,
      );
      throw rollback;
    });
  } catch (e) {
    if (e !== rollback) throw e;
  } finally {
    await db.end();
  }
  console.log('HT-21 vistas OK; todos los cambios de prueba revertidos');
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exitCode = 1;
});
