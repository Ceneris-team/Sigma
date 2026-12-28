import { randomUUID } from 'node:crypto';
import { config } from 'dotenv';
import postgres from 'postgres';
import { drizzle, PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';
import * as schema from '../../db/schema';
import { filas, RetencionService } from './retencion.service';

config({ quiet: true });
const url = process.env.DATABASE_URL;
const local =
  url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
class Rollback extends Error {}
function idBloqueo(bloqueo: Record<string, unknown>): string {
  if (typeof bloqueo.id !== 'string') {
    throw new Error('El bloqueo creado debe tener un identificador.');
  }
  return bloqueo.id;
}
const describeDb = local ? describe : describe.skip;
describeDb('HU-SA65 · PostgreSQL real con rollback', () => {
  let cx: ReturnType<typeof postgres>;
  let db: PostgresJsDatabase<typeof schema>;
  type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
  beforeAll(() => {
    cx = postgres(url!, { max: 1 });
    db = drizzle(cx, { schema });
  });
  afterAll(async () => {
    await cx.end();
  });
  jest.setTimeout(60000);
  async function escenario(
    fn: (
      s: RetencionService,
      tx: Tx,
      p: string,
      u: string,
      proyecto: string,
      ficha: string,
    ) => Promise<void>,
  ) {
    try {
      await db.transaction(async (tx) => {
        const [p] = await tx
          .insert(schema.programas)
          .values({
            codigo: `QA65-${randomUUID().slice(0, 8)}`,
            nombre: 'Retención QA rollback',
            esDemo: true,
          })
          .returning();
        const [rol] = await filas(
          tx,
          sql`INSERT INTO roles(nombre,etiqueta) VALUES(${`qa65_${randomUUID().slice(0, 8)}`},'QA') RETURNING id`,
        );
        const [u] = await filas<{ id: string }>(
          tx,
          sql`INSERT INTO usuarios(rol_id,nombres,apellidos,email,password_hash,programa_id)
          VALUES(${rol.id},'QA','Retención',${`${randomUUID()}@qa.invalid`},'no-login',${p.id}) RETURNING id`,
        );
        const [cliente] = await tx
          .insert(schema.clientes)
          .values({ razonSocial: 'QA', programaId: p.id })
          .returning();
        const [sede] = await tx
          .insert(schema.sedesMineras)
          .values({ nombre: 'QA', programaId: p.id })
          .returning();
        const [proyecto] = await tx
          .insert(schema.proyectos)
          .values({
            nombre: 'QA',
            programaId: p.id,
            clienteId: cliente.id,
            sedeMineraId: sede.id,
            fechaInicio: '2026-01-01',
            fechaFin: '2026-12-31',
          })
          .returning();
        const [agente] = await tx
          .insert(schema.agentesMonitoreo)
          .values({ nombre: 'QA', clave: 'qa65', programaId: p.id })
          .returning();
        const [ficha] = await tx
          .insert(schema.fichasMonitoreo)
          .values({
            proyectoId: proyecto.id,
            agenteId: agente.id,
            fechaCampo: '2026-01-01',
            horaInicio: '08:00',
            horaFin: '09:00',
            unidad: 'ppm',
            createdAt: '2020-01-01T00:00:00Z',
          })
          .returning();
        await fn(
          new RetencionService(tx),
          tx,
          p.id,
          u.id,
          proyecto.id,
          ficha.id,
        );
        throw new Rollback();
      });
    } catch (error) {
      if (!(error instanceof Rollback)) throw error;
    }
  }
  const foto = async (tx: Tx, proyecto: string, ficha: string) =>
    (
      await tx
        .insert(schema.fichaFotos)
        .values({
          proyectoId: proyecto,
          fichaId: ficha,
          fechaCampo: '2026-01-01',
          fotoUrl: `/uploads/qa-no-existe-${randomUUID()}.txt`,
          createdAt: '2020-01-01T00:00:00Z',
        })
        .returning()
    )[0];

  it('no activa reglas por defecto y no elimina registros al consultar ni ejecutar sin reglas', async () =>
    escenario(async (s, tx, p, u, _proy, f) => {
      expect((await s.estado(p)).politicas).toEqual(
        expect.arrayContaining([
          { tipo: 'fichas', dias: null, activa: false, version: 0 },
          { tipo: 'fotos', dias: null, activa: false, version: 0 },
        ]),
      );
      expect((await s.ejecutar(p, 'manual', u)).eliminados).toBe(0);
      expect(
        await filas(
          tx,
          sql`SELECT id FROM fichas_monitoreo WHERE id=${f}::uuid`,
        ),
      ).toHaveLength(1);
    }));
  it('guarda por tipo, detecta edición concurrente y audita actor y organización', async () =>
    escenario(async (s, tx, p, u) => {
      await s.guardar(p, 'fichas', { dias: 30, activa: false, version: 0 }, u);
      await s.guardar(p, 'fotos', { dias: 90, activa: true, version: 0 }, u);
      await expect(
        s.guardar(p, 'fotos', { dias: 1, activa: true, version: 0 }, u),
      ).rejects.toThrow(/cambió/);
      const e = await s.estado(p);
      expect(e.politicas.find((x) => x.tipo === 'fichas')?.dias).toBe(30);
      expect(e.politicas.find((x) => x.tipo === 'documentos')?.activa).toBe(
        false,
      );
      const audit = await filas<{
        usuario_id: string;
        datos_despues: { programaId: string };
      }>(
        tx,
        sql`SELECT * FROM auditoria_acciones WHERE registro_id=${p}::uuid AND accion='retencion.politica'`,
      );
      expect(audit).toHaveLength(2);
      expect(audit[0].usuario_id).toBe(u);
      expect(audit[0].datos_despues.programaId).toBe(p);
    }));
  it('purga solo vencidos, registra cada eliminación y conserva registros recientes', async () =>
    escenario(async (s, tx, p, u, proy, f) => {
      const a = await foto(tx, proy, f);
      // Verifica también que el trigger de borrado admite una foto sin bloqueo.
      await tx
        .transaction(async (nested) => {
          await nested.execute(
            sql`DELETE FROM ficha_fotos WHERE id=${a.id}::uuid`,
          );
          throw new Rollback();
        })
        .catch((error) => {
          if (!(error instanceof Rollback)) throw error;
        });
      await tx.execute(
        sql`UPDATE fichas_monitoreo SET created_at=now() WHERE id=${f}::uuid`,
      );
      await s.guardar(p, 'fotos', { dias: 30, activa: true, version: 0 }, u);
      const previo = await s.previsualizar(p);
      expect(previo[0].eliminables).toBe(1);
      const e = await s.ejecutar(p, 'cron', null);
      expect(e).toMatchObject({ eliminados: 1, errores: 0, origen: 'cron' });
      expect(e.fin).toBeTruthy();
      expect(
        await filas(
          tx,
          sql`SELECT id FROM fichas_monitoreo WHERE id=${f}::uuid`,
        ),
      ).toHaveLength(1);
      const audit = await filas<{
        datos_antes: { ejecucionId: string; origen: string };
      }>(
        tx,
        sql`SELECT * FROM auditoria_acciones WHERE accion='retencion.eliminar' AND datos_antes->>'programaId'=${p}`,
      );
      expect(audit).toHaveLength(1);
      expect(audit[0].datos_antes.ejecucionId).toBe(e.id);
      expect(audit[0].datos_antes.origen).toBe('cron');
      expect((await s.ejecutar(p, 'cron', null)).eliminados).toBe(0);
    }));
  it('no permite que la regla de fichas elimine fotos con otra retención; procesa primero las dependencias', async () =>
    escenario(async (s, tx, p, u, proy, f) => {
      await foto(tx, proy, f);
      await s.guardar(p, 'fichas', { dias: 30, activa: true, version: 0 }, u);
      expect((await s.previsualizar(p))[0].con_dependencias).toBe(1);
      expect((await s.ejecutar(p, 'manual', u)).eliminados).toBe(0);
      await s.guardar(p, 'fotos', { dias: 90, activa: true, version: 0 }, u);
      expect((await s.ejecutar(p, 'manual', u)).eliminados).toBe(2);
      expect(
        await filas(
          tx,
          sql`SELECT id FROM fichas_monitoreo WHERE id=${f}::uuid`,
        ),
      ).toHaveLength(0);
    }));
  it('hold de foto bloquea purga y borrados manuales de foto, ficha, proyecto y organización', async () =>
    escenario(async (s, tx, p, u, proy, f) => {
      const a = await foto(tx, proy, f);
      const [r] = await filas<{ id: string }>(
        tx,
        sql`SELECT id FROM retencion_recursos WHERE recurso_id=${a.id}::uuid`,
      );
      await s.bloquear(
        p,
        { motivo: 'Proceso judicial activo', recursoRegistroId: r.id },
        u,
      );
      await s.guardar(p, 'fotos', { dias: 1, activa: true, version: 0 }, u);
      expect(await s.ejecutar(p, 'manual', u)).toMatchObject({
        eliminados: 0,
        bloqueados: 1,
      });
      for (const [tabla, id] of [
        ['ficha_fotos', a.id],
        ['fichas_monitoreo', f],
        ['proyectos', proy],
        ['programas', p],
      ]) {
        await expect(
          tx.transaction(async (nested) =>
            nested.execute(
              sql`DELETE FROM ${sql.identifier(tabla)} WHERE id=${id}::uuid`,
            ),
          ),
        ).rejects.toMatchObject({
          cause: {
            code: 'P0001',
            message: expect.stringContaining('RETENCION_LEGAL:') as unknown,
          },
        });
      }
      expect(
        await filas(tx, sql`SELECT id FROM ficha_fotos WHERE id=${a.id}::uuid`),
      ).toHaveLength(1);
    }));
  it('hold de ficha se hereda a sus fotos; liberar exige registro y habilita la purga', async () =>
    escenario(async (s, tx, p, u, proy, f) => {
      await foto(tx, proy, f);
      const [r] = await filas<{ id: string }>(
        tx,
        sql`SELECT id FROM retencion_recursos WHERE recurso_id=${f}::uuid`,
      );
      const hold = await s.bloquear(
        p,
        { motivo: 'Conservar expediente', recursoRegistroId: r.id },
        u,
      );
      await s.guardar(p, 'fotos', { dias: 1, activa: true, version: 0 }, u);
      expect((await s.previsualizar(p))[0].bloqueados).toBe(1);
      await s.liberar(p, idBloqueo(hold), 'Proceso finalizado', u);
      expect((await s.ejecutar(p, 'manual', u)).eliminados).toBe(1);
      const [h] = await filas(
        tx,
        sql`SELECT * FROM retencion_bloqueos WHERE id=${hold.id}::uuid`,
      );
      expect(h.liberado_por).toBe(u);
      expect(h.motivo_liberacion).toBe('Proceso finalizado');
      expect(
        await filas(
          tx,
          sql`SELECT id FROM auditoria_acciones WHERE accion='retencion.liberar' AND registro_id=${p}::uuid`,
        ),
      ).toHaveLength(1);
    }));
  it('hold por proyecto protege también recursos nuevos', async () =>
    escenario(async (s, tx, p, u, proy, f) => {
      await s.bloquear(
        p,
        { motivo: 'Expediente protegido', proyectoId: proy },
        u,
      );
      await foto(tx, proy, f);
      await s.guardar(p, 'fotos', { dias: 1, activa: true, version: 0 }, u);
      expect((await s.previsualizar(p))[0].bloqueados).toBe(1);
      expect((await s.ejecutar(p, 'cron', null)).eliminados).toBe(0);
    }));
  it('no mezcla recursos ni bloqueos entre organizaciones', async () =>
    escenario(async (s, tx, p, u, _proy, f) => {
      const [otra] = await tx
        .insert(schema.programas)
        .values({
          codigo: `QA65B-${randomUUID().slice(0, 8)}`,
          nombre: 'Otra QA',
          esDemo: true,
        })
        .returning();
      const [r] = await filas<{ id: string }>(
        tx,
        sql`SELECT id FROM retencion_recursos WHERE recurso_id=${f}::uuid`,
      );
      await expect(
        s.bloquear(
          otra.id,
          { motivo: 'No autorizado', recursoRegistroId: r.id },
          u,
        ),
      ).rejects.toThrow(/organización/);
      expect(await s.recursos(otra.id)).toHaveLength(0);
      const h = await s.bloquear(p, { motivo: 'Proteger organización' }, u);
      await expect(
        s.liberar(otra.id, idBloqueo(h), 'No autorizado', u),
      ).rejects.toThrow(/no encontrada/);
      await s.guardar(
        otra.id,
        'fichas',
        { dias: 1, activa: true, version: 0 },
        u,
      );
      expect((await s.ejecutar(otra.id, 'cron', null)).eliminados).toBe(0);
    }));
  it('el original binario solo se elimina con regla de documentos activa y sin hold', async () =>
    escenario(async (s, tx, p, u) => {
      const id = randomUUID();
      await tx.insert(schema.gasArchivosOriginales).values({
        id,
        programaId: p,
        nombreArchivo: 'original.csv',
        tipoMime: 'text/csv',
        contenido: Buffer.from('abc'),
        tamanoBytes: 3,
        sha256: 'a'.repeat(64),
        createdAt: '2020-01-01T00:00:00Z',
      });
      await s.guardar(
        p,
        'documentos',
        { dias: 1, activa: false, version: 0 },
        u,
      );
      expect((await s.ejecutar(p, 'manual', u)).eliminados).toBe(0);
      const h = await s.bloquear(
        p,
        { motivo: 'Guardar originales', tipo: 'documentos' },
        u,
      );
      await s.guardar(
        p,
        'documentos',
        { dias: 1, activa: true, version: 1 },
        u,
      );
      expect((await s.ejecutar(p, 'cron', null)).bloqueados).toBe(1);
      await s.liberar(p, idBloqueo(h), 'Liberación autorizada', u);
      expect((await s.ejecutar(p, 'cron', null)).eliminados).toBe(1);
      expect(
        await filas(
          tx,
          sql`SELECT id FROM gas_archivos_originales WHERE id=${id}::uuid`,
        ),
      ).toHaveLength(0);
    }));
  it('si la auditoría falla, el borrado también se revierte', async () =>
    escenario(async (_s, tx, _p, _u, _proy, f) => {
      await expect(
        tx.transaction(async (nested) => {
          await nested.execute(
            sql`SELECT set_config('sigma.retencion_actor',${randomUUID()},true)`,
          );
          await nested.execute(
            sql`DELETE FROM fichas_monitoreo WHERE id=${f}::uuid`,
          );
        }),
      ).rejects.toThrow();
      expect(
        await filas(
          tx,
          sql`SELECT id FROM fichas_monitoreo WHERE id=${f}::uuid`,
        ),
      ).toHaveLength(1);
    }));
  it('conserva archivos compartidos y respeta un hold creado después del borrado lógico', async () =>
    escenario(async (s, tx, p, u, proy, f) => {
      const a = await foto(tx, proy, f);
      const b = await foto(tx, proy, f);
      await tx.execute(
        sql`UPDATE ficha_fotos SET foto_url=${a.fotoUrl} WHERE id=${b.id}::uuid`,
      );
      await tx.execute(sql`DELETE FROM ficha_fotos WHERE id=${a.id}::uuid`);
      await s.procesarArchivos(p, u);
      const [cola] = await filas(
        tx,
        sql`SELECT * FROM retencion_archivos_pendientes WHERE url=${a.fotoUrl}`,
      );
      expect(cola.estado).toBe('pendiente'); // La segunda foto todavía usa el archivo.
      const hold = await s.bloquear(
        p,
        { tipo: 'fotos', motivo: 'Conservar archivos pendientes' },
        u,
      );
      await tx
        .transaction(async (nested) => {
          await expect(
            nested.execute(sql`DELETE FROM ficha_fotos WHERE id=${b.id}::uuid`),
          ).rejects.toThrow();
          throw new Rollback();
        })
        .catch((e) => {
          if (!(e instanceof Rollback)) throw e;
        });
      await s.liberar(p, idBloqueo(hold), 'Finalizó el proceso', u);
      await tx.execute(sql`DELETE FROM ficha_fotos WHERE id=${b.id}::uuid`);
      const nuevoHold = await s.bloquear(
        p,
        { tipo: 'fotos', motivo: 'Suspender limpieza física' },
        u,
      );
      await s.procesarArchivos(p, u);
      expect(
        (
          await filas(
            tx,
            sql`SELECT estado FROM retencion_archivos_pendientes WHERE id=${cola.id}::uuid`,
          )
        )[0].estado,
      ).toBe('pendiente');
      await s.liberar(p, idBloqueo(nuevoHold), 'Limpieza autorizada', u);
      await s.procesarArchivos(p, u);
      expect(
        (
          await filas(
            tx,
            sql`SELECT estado FROM retencion_archivos_pendientes WHERE id=${cola.id}::uuid`,
          )
        )[0].estado,
      ).toBe('ausente');
    }));
});
