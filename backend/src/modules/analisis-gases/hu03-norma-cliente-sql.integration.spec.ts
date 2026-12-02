import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from 'dotenv';
import { eq, sql } from 'drizzle-orm';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '../../db/schema';
import { AnalisisDatosUmbrales } from './umbrales/analisis-datos-umbrales';
import { FUENTE_O2, REFERENCIA_SSO } from './umbrales/normas-gases.catalogo';
import type { GuardarUmbralInput } from './analisis-datos.contrato';

config({ quiet: true });
const url = process.env.DATABASE_URL;
const local =
  url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
const describeLocal = local ? describe : describe.skip;
const base: GuardarUmbralInput = {
  unidad: 'ppm',
  limiteInferior: null,
  limiteSuperior: 3,
  evacuacion: 6,
  holgura: null,
  stel: 6,
  twa: 3,
  umbralCambio: 1,
  fuenteNorma: 'Norma cliente QA v1 §4',
};

/** Tablas temporales y rollback: no modifica datos ni aplica migraciones a la base compartida. */
describeLocal('HU-03: catálogo propio en PostgreSQL aislado', () => {
  async function comprobar(
    prueba: (db: PostgresJsDatabase<typeof schema>) => Promise<void>,
  ) {
    const cx = postgres(url!, { max: 1, connect_timeout: 5 });
    const db = drizzle(cx, { schema });
    const rollback = new Error('Rollback HU-03');
    try {
      await db.transaction(async (tx) => {
        await tx.execute(
          sql.raw(`
          CREATE TEMP TABLE gas_umbrales (
            tenant_id uuid, id uuid PRIMARY KEY DEFAULT gen_random_uuid(), programa_id uuid NOT NULL,
            gas varchar(20) NOT NULL, unidad varchar(20) NOT NULL,
            limite_inferior numeric(12,4), limite_superior numeric(12,4), evacuacion numeric(12,4),
            holgura numeric(12,4), stel numeric(12,4), twa numeric(12,4),
            umbral_cambio numeric(12,4) NOT NULL DEFAULT 1, tolerancia_deriva numeric(12,4) NOT NULL DEFAULT 0,
            fuente_norma varchar(120), limite_inferior_equipo numeric(12,4), limite_superior_equipo numeric(12,4),
            stel_equipo numeric(12,4), twa_equipo numeric(12,4), sobre_limite_equipo numeric(12,4),
            fuente_equipo varchar(300), equipo_visto_en timestamptz, updated_at timestamptz NOT NULL DEFAULT now(),
            UNIQUE(programa_id, gas)
          ) ON COMMIT DROP;
          CREATE TEMP TABLE auditoria_acciones (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(), usuario_id uuid, accion varchar(100) NOT NULL,
            tabla_afectada varchar(100), registro_id uuid, datos_antes jsonb, datos_despues jsonb,
            ip_origen varchar(45), created_at timestamptz NOT NULL DEFAULT now()
          ) ON COMMIT DROP;
        `),
        );
        await prueba(tx);
        throw rollback;
      });
    } catch (e) {
      if (e !== rollback) throw e;
    } finally {
      await cx.end();
    }
  }

  it('SIG-274: crea antes de importar lecturas, con todos sus campos, fuente y aislamiento por espacio', async () => {
    await comprobar(async (db) => {
      const a = randomUUID(),
        b = randomUUID(),
        actor = randomUUID();
      const cliente = new AnalisisDatosUmbrales(db, () => Promise.resolve(a));
      const otro = new AnalisisDatosUmbrales(db, () => Promise.resolve(b));
      expect(await cliente.guardarUmbral('H2S', base, actor)).toMatchObject({
        gas: 'H2S',
        unidad: 'ppm',
        limiteSuperior: 3,
        evacuacion: 6,
        stel: 6,
        twa: 3,
        fuenteNorma: base.fuenteNorma,
      });
      await otro.guardarUmbral(
        'H2S',
        {
          ...base,
          limiteSuperior: 10,
          evacuacion: 15,
          stel: 15,
          twa: 10,
          fuenteNorma: REFERENCIA_SSO,
        },
        actor,
      );
      await cliente.guardarUmbral(
        'H2S',
        { ...base, limiteSuperior: 2, fuenteNorma: 'Norma cliente QA v2 §4' },
        actor,
      );
      const filas = await db.select().from(schema.gasUmbrales);
      expect(filas.find((u) => u.programaId === a)?.limiteSuperior).toBe(
        '2.0000',
      );
      expect(filas.find((u) => u.programaId === b)?.limiteSuperior).toBe(
        '10.0000',
      );
      const eventos = await db.select().from(schema.auditoriaAcciones);
      expect(eventos).toHaveLength(3);
      expect(eventos[0]).toMatchObject({
        usuarioId: actor,
        datosAntes: null,
        datosDespues: { programaId: a },
      });
    });
  });

  it('DEF-HU03-01: un límite negativo no se guarda ni genera auditoría', async () => {
    await comprobar(async (db) => {
      const svc = new AnalisisDatosUmbrales(db, () =>
        Promise.resolve(randomUUID()),
      );
      await expect(
        svc.guardarUmbral('H2S', { ...base, limiteSuperior: -1 }, randomUUID()),
      ).rejects.toThrow('mayores o iguales a cero');
      expect(await db.select().from(schema.gasUmbrales)).toEqual([]);
      expect(await db.select().from(schema.auditoriaAcciones)).toEqual([]);
    });
  });

  it('SIG-276: un gas sin norma conserva sus límites y fuente en null, sin heredar otra plantilla', async () => {
    await comprobar(async (db) => {
      const svc = new AnalisisDatosUmbrales(db, () =>
        Promise.resolve(randomUUID()),
      );
      const actor = randomUUID();
      const respuesta = await svc.guardarUmbral(
        'XYZ',
        {
          ...base,
          limiteSuperior: null,
          evacuacion: null,
          stel: null,
          twa: null,
          fuenteNorma: null,
        },
        actor,
      );
      expect(respuesta).toMatchObject({
        limiteInferior: null,
        limiteSuperior: null,
        evacuacion: null,
        stel: null,
        twa: null,
        fuenteNorma: null,
        norma: null,
      });
      const eventos = await db.select().from(schema.auditoriaAcciones);
      expect(eventos).toHaveLength(1);
      expect(eventos[0].usuarioId).toBe(actor);
    });
  });

  it('OBS-02: la migración aclara solo la fuente heredada de O2, audita e ignora las fuentes propias', async () => {
    await comprobar(async (db) => {
      const [heredada, propia] = await db
        .insert(schema.gasUmbrales)
        .values([
          {
            programaId: randomUUID(),
            gas: 'O2',
            unidad: '%vol',
            limiteInferior: '19.5',
            limiteSuperior: '23.5',
            fuenteNorma: REFERENCIA_SSO,
          },
          {
            programaId: randomUUID(),
            gas: 'O2',
            unidad: '%vol',
            limiteInferior: '20',
            limiteSuperior: '23',
            fuenteNorma: 'Norma propia',
          },
        ])
        .returning();
      const migracion = readFileSync(
        join(__dirname, '../../../drizzle/0144_hu03_fuente_o2.sql'),
        'utf8',
      );
      await db.execute(sql.raw(migracion));
      await db.execute(sql.raw(migracion));
      // SS-17 cambió la cita pública sin reescribir la migración histórica.
      const aclaracion = readFileSync(
        join(
          __dirname,
          '../../../drizzle/0148_ss17_fuente_o2_lenguaje_claro.sql',
        ),
        'utf8',
      );
      await db.execute(sql.raw(aclaracion));
      await db.execute(sql.raw(aclaracion));
      const [u] = await db
        .select()
        .from(schema.gasUmbrales)
        .where(eq(schema.gasUmbrales.id, heredada.id));
      expect(u).toMatchObject({
        fuenteNorma: FUENTE_O2,
        limiteInferior: '19.5000',
        limiteSuperior: '23.5000',
      });
      const [p] = await db
        .select()
        .from(schema.gasUmbrales)
        .where(eq(schema.gasUmbrales.id, propia.id));
      expect(p.fuenteNorma).toBe('Norma propia');
      expect(await db.select().from(schema.auditoriaAcciones)).toHaveLength(2);
    });
  });
});
