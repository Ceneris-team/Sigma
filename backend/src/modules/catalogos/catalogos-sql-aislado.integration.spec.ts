import { randomUUID } from 'node:crypto';
import { config } from 'dotenv';
import { and, eq, sql } from 'drizzle-orm';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { programaContextoStorage } from '../../common/programa-contexto';
import * as schema from '../../db/schema';
import { CatalogosService } from './catalogos.service';
import { exportarFilas, leerFilas } from './libro-catalogos';

config({ quiet: true });
const url = process.env.DATABASE_URL;
const local =
  url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
const describeLocal = local ? describe : describe.skip;
const columnas = ['ID', 'Campo', 'Valor', 'Orden', 'Activo'];

/**
 * Prueba SQL sin modificar datos de la base local, aunque esté sin migrar.
 * Las tablas TEMP ocultan las tablas reales solo dentro de esta conexión.
 * Verifica el filtro del servicio incluso SIN RLS; no certifica las políticas
 * ni el trigger tenant de producción (requieren HT-20 migrado).
 */
describeLocal('SIG-406/407/408: catálogos, SQL aislado con rollback', () => {
  async function comprobar(
    prueba: (
      cat: CatalogosService,
      db: PostgresJsDatabase<typeof schema>,
      actor: string,
    ) => Promise<void>,
  ) {
    const cx = postgres(url!, { max: 1, connect_timeout: 5 });
    const db = drizzle(cx, { schema });
    const rollback = new Error('Revertir prueba SIG-85');
    try {
      await db.transaction(async (tx) => {
        await tx.execute(
          sql.raw(`
          CREATE TEMP TABLE catalogo_opciones (
            tenant_id uuid, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            campo varchar(100) NOT NULL, valor varchar(300) NOT NULL,
            orden integer NOT NULL DEFAULT 0, activo boolean NOT NULL DEFAULT true,
            creado_por uuid, programa_id uuid NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
            UNIQUE (programa_id, campo, valor)
          ) ON COMMIT DROP;
          CREATE TEMP TABLE auditoria_acciones (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(), usuario_id uuid, accion varchar(100) NOT NULL,
            tabla_afectada varchar(100), registro_id uuid, datos_antes jsonb, datos_despues jsonb,
            ip_origen varchar(45), created_at timestamptz NOT NULL DEFAULT now()
          ) ON COMMIT DROP;
        `),
        );
        await programaContextoStorage.run(
          {
            id: randomUUID(),
            codigo: 'QA-SIG85',
            esDemo: false,
            plantillaCodigo: null,
          },
          () => prueba(new CatalogosService(tx), tx, randomUUID()),
        );
        throw rollback;
      });
    } catch (e) {
      if (e !== rollback) throw e;
    } finally {
      await cx.end();
    }
  }

  it('CP-198/199: DELETE conserva la fila y audita crear, modificar y desactivar', async () => {
    await comprobar(async (cat, db, actor) => {
      const creada = await cat.crear(
        'cv_actividad',
        { valor: 'Inspección' },
        actor,
      );
      await cat.actualizar(creada.id, { valor: 'Inspección de planta' }, actor);
      await cat.eliminar(creada.id, actor);
      const [conservada] = await db
        .select()
        .from(schema.catalogoOpciones)
        .where(eq(schema.catalogoOpciones.id, creada.id));
      expect(conservada).toMatchObject({
        id: creada.id,
        activo: false,
        creadoPor: actor,
      });
      expect(await cat.listarPorCampo('cv_actividad')).toEqual([]);
      expect(await cat.listarPorCampo('cv_actividad', true)).toHaveLength(1);
      const eventos = await db.select().from(schema.auditoriaAcciones);
      expect(eventos.map((e) => e.accion)).toEqual([
        'catalogos.crear',
        'catalogos.modificar',
        'catalogos.desactivar',
      ]);
      expect(eventos[2]).toMatchObject({
        usuarioId: actor,
        registroId: creada.id,
        datosAntes: { activo: true, valor: 'Inspección de planta' },
        datosDespues: { activo: false, programaId: creada.programaId },
      });
      await cat.actualizar(creada.id, { activo: true }, actor);
      expect(await cat.listarPorCampo('cv_actividad')).toHaveLength(1);
    });
  });

  it('CP-197/DEF-23: PATCH, DELETE e importación no acceden al ID de otro espacio, sin depender de RLS', async () => {
    await comprobar(async (cat, db, actor) => {
      const [ajena] = await db
        .insert(schema.catalogoOpciones)
        .values({
          programaId: randomUUID(),
          campo: 'cv_area',
          valor: 'Área ajena',
        })
        .returning();
      expect(await cat.listarTodos()).toEqual([]);
      await expect(
        cat.actualizar(ajena.id, { valor: 'Alterada' }, actor),
      ).rejects.toThrow('no encontrada');
      await expect(cat.eliminar(ajena.id, actor)).rejects.toThrow(
        'no encontrada',
      );
      const excel = await exportarFilas('Catálogos', columnas, [
        [ajena.id, ajena.campo, 'Alterada', 0, 'No'],
      ]);
      await expect(cat.importar(excel, actor)).rejects.toThrow('Fila 2');
      const [conservada] = await db
        .select()
        .from(schema.catalogoOpciones)
        .where(eq(schema.catalogoOpciones.id, ajena.id));
      expect(conservada).toMatchObject({ activo: true, valor: 'Área ajena' });
      expect(await db.select().from(schema.auditoriaAcciones)).toEqual([]);
    });
  });

  it('CP-200/201: exporta XLSX y permite reimportar modificaciones y bajas sin perder IDs', async () => {
    await comprobar(async (cat, db, actor) => {
      const excel = await exportarFilas('Catálogos', columnas, [
        [null, 'cv_nrr', '25', 1, 'Sí'],
        [null, 'cv_calibrador', 'Calibrador QA', 2, 'Sí'],
      ]);
      expect(await cat.importar(excel, actor)).toEqual({
        creadas: 2,
        actualizadas: 0,
      });
      const [nrr] = await cat.listarPorCampo('cv_nrr');
      const cambio = await exportarFilas('Catálogos', columnas, [
        [nrr.id, nrr.campo, '27', 3, 'No'],
      ]);
      expect(await cat.importar(cambio, actor)).toEqual({
        creadas: 0,
        actualizadas: 1,
      });
      const filas = await leerFilas(
        await cat.exportar(actor),
        'Catálogos',
        ['id'],
        columnas.map((c) => c.toLowerCase()),
        500,
      );
      expect(filas).toHaveLength(2);
      expect(filas.find((f) => f.datos.id === nrr.id)?.datos).toMatchObject({
        valor: '27',
        orden: '3',
        activo: 'No',
      });
      const eventos = await db.select().from(schema.auditoriaAcciones);
      expect(eventos.map((e) => e.accion)).toContain('catalogos.exportar');
      expect(
        eventos.filter((e) => e.accion === 'catalogos.importar'),
      ).toHaveLength(2);
    });
  });

  it('CP-202: una fila inválida revierte las altas y su auditoría de todo el archivo', async () => {
    await comprobar(async (cat, db, actor) => {
      const excel = await exportarFilas('Catálogos', columnas, [
        [null, 'cv_area', 'Planta', 0, 'Sí'],
        [null, 'cv_nrr', '25 dB', 0, 'Sí'],
      ]);
      await expect(cat.importar(excel, actor)).rejects.toThrow('Fila 3');
      expect(await cat.listarTodos()).toEqual([]);
      expect(await db.select().from(schema.auditoriaAcciones)).toEqual([]);
    });
  });

  it('rechaza duplicados y conserva la auditoría al fallar una modificación', async () => {
    await comprobar(async (cat, db, actor) => {
      const a = await cat.crear('cv_area', { valor: 'A' }, actor);
      await cat.crear('cv_area', { valor: 'B' }, actor);
      await expect(cat.crear('cv_area', { valor: 'A' }, actor)).rejects.toThrow(
        'Ya existe',
      );
      await expect(cat.actualizar(a.id, { valor: 'B' }, actor)).rejects.toThrow(
        'Ya existe',
      );
      expect(await cat.listarTodos()).toHaveLength(2);
      expect(
        await db
          .select()
          .from(schema.auditoriaAcciones)
          .where(
            and(
              eq(schema.auditoriaAcciones.registroId, a.id),
              eq(schema.auditoriaAcciones.accion, 'catalogos.modificar'),
            ),
          ),
      ).toEqual([]);
    });
  });
});
