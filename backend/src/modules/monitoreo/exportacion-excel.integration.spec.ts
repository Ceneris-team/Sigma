import { IdentidadService } from '../identidad/identidad.service';
/**
 * HU-35 · exportación Excel por agente contra PostgreSQL real (rollback).
 *
 * Cubre los tres criterios: columnas elegidas y ordenadas por agente (CA1),
 * generación en segundo plano con aviso al terminar (CA2) y filtros por
 * fecha, estado, sede y monitorista (CA3). La cola en memoria se sustituye
 * por una llamada directa a `procesar` para que todo ocurra dentro de la
 * transacción que se deshace al final.
 */
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { resolve } from 'node:path';
import { config } from 'dotenv';
import { eq, sql } from 'drizzle-orm';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as ExcelJS from 'exceljs';
import * as schema from '../../db/schema';
import { programaContextoStorage } from '../../common/programa-contexto';
import { BaseDatosService } from './base-datos.service';
import { ExportacionExcelService } from './exportacion-excel.service';

config({ quiet: true });
const url = process.env.DATABASE_URL;
const local =
  url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
const describeSql = local ? describe : describe.skip;

class Deshacer extends Error {
  constructor(readonly resultado: unknown) {
    super('Rollback HU-35');
  }
}

interface Escenario {
  s: ExportacionExcelService;
  tx: unknown;
  agenteId: string;
  sedeNorte: string;
  sedeSur: string;
  usuarioId: string;
}

async function leerExcel(ruta: string): Promise<string[][]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(ruta);
  const ws = wb.worksheets[0];
  const filas: string[][] = [];
  ws.eachRow((row) => {
    const valores = row.values as unknown[];
    filas.push(
      valores
        .slice(1)
        .map((v) =>
          v == null
            ? ''
            : typeof v === 'object'
              ? JSON.stringify(v)
              : String(v as string | number),
        ),
    );
  });
  return filas;
}

describeSql(
  'HU-35 · exportación Excel por agente (PostgreSQL, rollback)',
  () => {
    let cx: ReturnType<typeof postgres>;
    let db: ReturnType<typeof drizzle<typeof schema>>;
    const archivos: string[] = [];

    beforeAll(() => {
      cx = postgres(url!, { max: 1, connect_timeout: 5 });
      db = drizzle(cx, { schema });
    });
    afterAll(async () => {
      for (const a of archivos) await fs.rm(a, { force: true });
      await cx?.end();
    });
    jest.setTimeout(60000);

    async function escenario<T>(fn: (e: Escenario) => Promise<T>): Promise<T> {
      try {
        await db.transaction(async (tx) => {
          const sufijo = randomUUID().slice(0, 8);
          const [p] = await tx
            .insert(schema.programas)
            .values({
              codigo: `QA35-${sufijo}`,
              nombre: 'HU-35 rollback',
              esDemo: true,
            })
            .returning();
          const ctx = {
            id: p.id,
            codigo: p.codigo,
            esDemo: true,
            plantillaCodigo: null,
          };
          await programaContextoStorage.run(ctx, async () => {
            const [cliente] = await tx.execute<{ id: string }>(sql`
            INSERT INTO clientes (razon_social, programa_id) VALUES ('Minera QA', ${p.id}) RETURNING id`);
            const [norte] = await tx.execute<{ id: string }>(sql`
            INSERT INTO sedes_mineras (nombre, programa_id) VALUES ('Sede Norte', ${p.id}) RETURNING id`);
            const [sur] = await tx.execute<{ id: string }>(sql`
            INSERT INTO sedes_mineras (nombre, programa_id) VALUES ('Sede Sur', ${p.id}) RETURNING id`);
            const proyecto = async (sedeId: string) => {
              const [r] = await tx.execute<{ id: string }>(sql`
              INSERT INTO proyectos (nombre, cliente_id, sede_minera_id, programa_id, fecha_inicio, fecha_fin)
              VALUES ('Proyecto QA', ${cliente.id}, ${sedeId}, ${p.id}, '2026-01-01', '2026-12-31') RETURNING id`);
              return r.id;
            };
            const proyNorte = await proyecto(norte.id);
            const proySur = await proyecto(sur.id);
            const [agente] = await tx.execute<{ id: string }>(sql`
            INSERT INTO agentes_monitoreo (nombre, clave, programa_id)
            VALUES ('Dosimetría', ${`dosimetria-qa-${sufijo}`}, ${p.id}) RETURNING id`);
            const [rol] = await tx.execute<{ id: string }>(sql`
            INSERT INTO roles (nombre, etiqueta) VALUES (${`qa_hu35_${sufijo}`}, 'QA HU35') RETURNING id`);
            const [usuario] = await tx.execute<{ id: string }>(sql`
            INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, programa_id)
            VALUES (${rol.id}, 'Gabinete', 'HU35', ${`qa-hu35-${sufijo}@sigma.test`}, 'inutilizable-qa', ${p.id})
            RETURNING id`);

            const ficha = (
              proyectoId: string,
              fecha: string,
              estado: string,
              nombre: string,
              responsable: string,
            ) =>
              tx.execute(sql`
            INSERT INTO fichas_monitoreo
              (proyecto_id, agente_id, fecha_campo, hora_inicio, hora_fin, unidad, estado,
               nombre_evaluado, puesto_evaluado, datos_agente)
            VALUES (${proyectoId}, ${agente.id}, ${fecha}, '07:00', '15:00', 'dB', ${estado},
                    ${nombre}, 'Operador', ${JSON.stringify({ responsableEvaluacion: responsable })}::jsonb)`);
            await ficha(
              proyNorte,
              '2026-03-10',
              'aprobada',
              'Ana Norte',
              'Luis Pérez',
            );
            await ficha(
              proyNorte,
              '2026-03-20',
              'aprobada',
              'Beto Norte',
              'María Gómez',
            );
            await ficha(
              proySur,
              '2026-03-15',
              'aprobada',
              'Carla Sur',
              'Luis Pérez',
            );
            await ficha(
              proySur,
              '2026-04-05',
              'observado',
              'Dino Sur',
              'Luis Pérez',
            );
            await ficha(
              proyNorte,
              '2026-02-01',
              'borrador',
              'Eva Norte',
              'Luis Pérez',
            );

            const base = new BaseDatosService(tx);
            const s = new ExportacionExcelService(
              new IdentidadService(tx),
              tx,
              base,
            );
            // Sin cola: cada prueba llama a `procesar` dentro de la transacción.
            // `encolar` es privado: se espía por su forma, sin tocar el tipo público.
            jest
              .spyOn(s as unknown as { encolar: () => void }, 'encolar')
              .mockImplementation(() => undefined);
            throw new Deshacer(
              await fn({
                s,
                tx,
                agenteId: agente.id,
                sedeNorte: norte.id,
                sedeSur: sur.id,
                usuarioId: usuario.id,
              }),
            );
          });
        });
      } catch (e) {
        if (e instanceof Deshacer) return e.resultado as T;
        throw e;
      }
      throw new Error('La prueba debe terminar con rollback.');
    }

    async function exportarYLeer(
      s: ExportacionExcelService,
      usuarioId: string,
      solicitud: Parameters<ExportacionExcelService['solicitar']>[0],
    ) {
      const pedida = await s.solicitar(solicitud, usuarioId);
      expect(pedida.estado).toBe('pendiente');
      await s.procesar(pedida.id);
      const { ruta, nombre } = await s.archivoParaDescargar(pedida.id);
      archivos.push(ruta);
      return { pedida, nombre, filas: await leerExcel(ruta) };
    }

    it('CA1 · guarda columnas elegidas y ordenadas por agente, y el Excel sale con ese orden', async () => {
      await escenario(async ({ s, agenteId, usuarioId }) => {
        const inicial = await s.obtenerColumnas(agenteId);
        expect(inicial.configurada).toBe(false);
        expect(inicial.columnas).toHaveLength(70);
        expect(inicial.sugeridas).toEqual(
          expect.arrayContaining(['lmax', 'twa', 'fecha']),
        );
        expect(inicial.sugeridas).not.toContain('ejeX');

        const orden = [
          'nombreTrabajador',
          'fecha',
          'monitoristaResponsable',
          'agente',
        ];
        const guardada = await s.guardarColumnas(agenteId, orden, usuarioId);
        expect(guardada.configurada).toBe(true);
        expect(guardada.columnas).toEqual(orden);

        const { filas, nombre } = await exportarYLeer(s, usuarioId, {
          agenteId,
        });
        expect(nombre).toMatch(
          /^base-datos-qa35-.*-dosimetria-\d{8}-\d{4}\.xlsx$/,
        );
        expect(filas[0]).toEqual([
          'NOMBRE DEL TRABAJADOR',
          'FECHA',
          'Monitorista Responsable',
          'AGENTE',
        ]);
        // Por defecto, solo aprobadas: 3 fichas.
        expect(filas).toHaveLength(1 + 3);
        expect(
          filas
            .slice(1)
            .map((f) => f[0])
            .sort(),
        ).toEqual(['Ana Norte', 'Beto Norte', 'Carla Sur']);
      });
    });

    it('CA1 · rechaza columnas desconocidas, repetidas o vacías; restablecer vuelve al layout completo', async () => {
      await escenario(async ({ s, agenteId, usuarioId }) => {
        await expect(
          s.guardarColumnas(agenteId, ['fecha', 'noExiste'], usuarioId),
        ).rejects.toThrow('no existen');
        await expect(
          s.guardarColumnas(agenteId, ['fecha', 'fecha'], usuarioId),
        ).rejects.toThrow('repetidas');
        await expect(
          s.guardarColumnas(agenteId, [], usuarioId),
        ).rejects.toThrow('al menos una');
        await s.guardarColumnas(agenteId, ['fecha'], usuarioId);
        const restablecida = await s.restablecerColumnas(agenteId);
        expect(restablecida.configurada).toBe(false);
        expect(restablecida.columnas).toHaveLength(70);
      });
    });

    it('CA2 · la solicitud vuelve pendiente al instante; al procesar queda lista con aviso que se marca una vez', async () => {
      await escenario(async ({ s, tx, agenteId, usuarioId }) => {
        const pedida = await s.solicitar({ agenteId }, usuarioId);
        expect(pedida).toMatchObject({
          estado: 'pendiente',
          descargable: false,
          avisoPendiente: false,
        });

        await s.procesar(pedida.id);
        const [vista] = await s.listar(usuarioId);
        expect(vista).toMatchObject({
          id: pedida.id,
          estado: 'lista',
          filas: 3,
          descargable: true,
          avisoPendiente: true,
        });
        expect(vista.agenteNombre).toBe('Dosimetría');
        archivos.push((await s.archivoParaDescargar(pedida.id)).ruta);

        const db2 = tx as typeof db;
        const avisos = await db2
          .select({ titulo: schema.notificacionesEspacio.titulo })
          .from(schema.notificacionesEspacio)
          .where(
            eq(schema.notificacionesEspacio.titulo, 'Excel listo: Dosimetría'),
          );
        expect(avisos).toHaveLength(1);

        await s.marcarAvisoVisto(pedida.id, usuarioId);
        const [vista2] = await s.listar(usuarioId);
        expect(vista2.avisoPendiente).toBe(false);
      });
    });

    it('CA3 · filtra por fecha, estado, sede y monitorista', async () => {
      await escenario(
        async ({ s, agenteId, sedeNorte, sedeSur, usuarioId }) => {
          await s.guardarColumnas(
            agenteId,
            ['nombreTrabajador', 'fecha'],
            usuarioId,
          );
          const nombres = async (filtros: Record<string, unknown>) =>
            (await exportarYLeer(s, usuarioId, { agenteId, filtros })).filas
              .slice(1)
              .map((f) => f[0])
              .sort();

          expect(
            await nombres({
              fechaDesde: '2026-03-12',
              fechaHasta: '2026-03-31',
            }),
          ).toEqual(['Beto Norte', 'Carla Sur']);
          expect(await nombres({ estados: ['observado', 'borrador'] })).toEqual(
            ['Dino Sur', 'Eva Norte'],
          );
          expect(await nombres({ sedeId: sedeNorte })).toEqual([
            'Ana Norte',
            'Beto Norte',
          ]);
          expect(
            await nombres({
              sedeId: sedeSur,
              estados: ['aprobada', 'observado'],
            }),
          ).toEqual(['Carla Sur', 'Dino Sur']);
          expect(await nombres({ monitorista: '  luis PEREZ ' })).toEqual([
            'Ana Norte',
            'Carla Sur',
          ]);

          const opciones = await s.opciones();
          expect(opciones.agentes.map((a) => a.nombre)).toEqual(['Dosimetría']);
          expect(opciones.sedes.map((x) => x.nombre)).toEqual([
            'Sede Norte',
            'Sede Sur',
          ]);
          expect(opciones.monitoristas).toEqual(['Luis Pérez', 'María Gómez']);
        },
      );
    });

    it('CA3 · rechaza filtros inválidos y sedes de otro espacio', async () => {
      await escenario(async ({ s, agenteId, usuarioId }) => {
        await expect(
          s.solicitar(
            { agenteId, filtros: { fechaDesde: '10/03/2026' } },
            usuarioId,
          ),
        ).rejects.toThrow('AAAA-MM-DD');
        await expect(
          s.solicitar(
            {
              agenteId,
              filtros: { fechaDesde: '2026-04-01', fechaHasta: '2026-03-01' },
            },
            usuarioId,
          ),
        ).rejects.toThrow('posterior');
        await expect(
          s.solicitar(
            { agenteId, filtros: { estados: ['inventado' as never] } },
            usuarioId,
          ),
        ).rejects.toThrow('Estados no válidos');
        await expect(
          s.solicitar(
            { agenteId, filtros: { sedeId: randomUUID() } },
            usuarioId,
          ),
        ).rejects.toThrow('no pertenece');
      });
    });

    it('OBS-43 · el desplegable muestra una sola opción por monitorista aunque se escriba distinto', async () => {
      await escenario(async ({ s, tx }) => {
        const t = tx as typeof db;
        await t.execute(sql`
          UPDATE fichas_monitoreo
             SET datos_agente = ${JSON.stringify({ responsableEvaluacion: 'LUIS  PEREZ' })}::jsonb
           WHERE nombre_evaluado = 'Dino Sur'`);
        const opciones = await s.opciones();
        expect(opciones.monitoristas).toEqual(['Luis Pérez', 'María Gómez']);
      });
    });

    it('OBS-44 · la base rechaza una exportación con el agente de otro espacio y acepta la del propio o sin agente', async () => {
      await escenario(async ({ tx, agenteId, usuarioId }) => {
        const t = tx as typeof db;
        const [{ programa_id: programaId, tenant_id: tenantId }] =
          await t.execute<{
            programa_id: string;
            tenant_id: string;
          }>(
            sql`SELECT programa_id, tenant_id FROM agentes_monitoreo WHERE id = ${agenteId}`,
          );

        const [otro] = await t
          .insert(schema.programas)
          .values({
            codigo: `QA35B-${randomUUID().slice(0, 8)}`,
            nombre: 'HU-35 otro espacio',
            esDemo: true,
          })
          .returning();
        const [ajeno] = await t.execute<{ id: string }>(sql`
          INSERT INTO agentes_monitoreo (nombre, clave, programa_id)
          VALUES ('Agente ajeno', ${`ajeno-qa-${randomUUID().slice(0, 8)}`}, ${otro.id}) RETURNING id`);
        const exportar = (agente: string | null) =>
          t.execute<{ id: string }>(sql`
            INSERT INTO exportaciones_excel (tenant_id, programa_id, agente_id, solicitado_por)
            VALUES (${tenantId}, ${programaId}, ${agente}, ${usuarioId}) RETURNING id`);

        let codigo: string | undefined;
        try {
          await t.transaction(async (sp) => {
            await sp.execute(sql`
              INSERT INTO exportaciones_excel (tenant_id, programa_id, agente_id, solicitado_por)
              VALUES (${tenantId}, ${programaId}, ${ajeno.id}, ${usuarioId})`);
          });
        } catch (e) {
          const err = e as { code?: string; cause?: { code?: string } };
          codigo = err.code ?? err.cause?.code;
        }
        expect(codigo).toBe('23503');

        // La FK compuesta no estorba lo válido: el agente del espacio o ninguno.
        expect(await exportar(agenteId)).toHaveLength(1);
        expect(await exportar(null)).toHaveLength(1);
      });
    });

    it('sin columnas configuradas, el agente exporta el layout auditado completo', async () => {
      await escenario(async ({ s, agenteId, usuarioId }) => {
        const { filas } = await exportarYLeer(s, usuarioId, { agenteId });
        // Layout auditado: fila de grupos + fila de encabezados, columna A vacía.
        expect(filas[1][1]).toBe('FECHA');
        expect(filas).toHaveLength(2 + 3);
      });
    });

    it('el archivo se guarda fuera de lo que se sirve como estático', async () => {
      await escenario(async ({ s, agenteId, usuarioId }) => {
        const { pedida } = await exportarYLeer(s, usuarioId, { agenteId });
        const { ruta } = await s.archivoParaDescargar(pedida.id);
        expect(
          ruta.startsWith(resolve(process.cwd(), 'storage', 'exportaciones')),
        ).toBe(true);
        expect(ruta).not.toContain(`${resolve(process.cwd(), 'uploads')}`);
      });
    });
  },
);
