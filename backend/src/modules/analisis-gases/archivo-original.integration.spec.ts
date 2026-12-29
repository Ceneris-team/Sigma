import { randomUUID, createHash } from 'node:crypto';
import { config } from 'dotenv';
import { sql } from 'drizzle-orm';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as ExcelJS from 'exceljs';
import * as schema from '../../db/schema';
import { programaContextoStorage } from '../../common/programa-contexto';
import { AnalisisDatosService } from './analisis-datos.service';
import * as originales from './importacion/archivo-original';

config({ quiet: true });
const url = process.env.DATABASE_URL;
const local =
  url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
const describeSql = local ? describe : describe.skip;
class Deshacer extends Error {
  constructor(readonly resultado: unknown) {
    super('Rollback HU-05');
  }
}
const csv = Buffer.from(
  '\ufeffTime,SO2 (ppm)\r\n28/10/2026 06:00:00,1\r\n28/10/2026 06:01:00,2\r\n',
  'utf8',
);
const eleccion = [
  { clave: 'archivo:0', numeroSerie: 'CW-ORIGINAL-QA', registrar: true },
];

describeSql('HU-05 · originales y auditoría en PostgreSQL (rollback)', () => {
  let cx: ReturnType<typeof postgres>;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
  beforeAll(() => {
    cx = postgres(url!, { max: 1, connect_timeout: 5 });
    db = drizzle(cx, { schema });
  });
  afterAll(async () => {
    await cx?.end();
  });
  jest.setTimeout(60000);
  async function escenario<T>(
    fn: (
      s: AnalisisDatosService,
      tx: Tx,
      programaId: string,
      usuarioId: string,
    ) => Promise<T>,
  ): Promise<T> {
    try {
      await db.transaction(async (tx) => {
        const [p] = await tx
          .insert(schema.programas)
          .values({
            codigo: `QA-HU05-${randomUUID().slice(0, 8)}`,
            nombre: 'HU05 rollback',
            esDemo: true,
          })
          .returning();
        const [rol] = await tx.execute(sql`INSERT INTO roles (nombre, etiqueta)
          VALUES (${`qa_hu05_${randomUUID().slice(0, 8)}`}, 'QA HU05') RETURNING id`);
        const [usuario] =
          await tx.execute(sql`INSERT INTO usuarios (rol_id,nombres,apellidos,email,password_hash,programa_id)
          VALUES (${rol.id}, 'Líder', 'HU05', ${`qa-hu05-${randomUUID()}@sigma.test`}, 'inutilizable-qa', ${p.id}) RETURNING id`);
        await programaContextoStorage.run(
          { id: p.id, codigo: p.codigo, esDemo: true, plantillaCodigo: null },
          async () => {
            throw new Deshacer(
              await fn(
                new AnalisisDatosService(tx),
                tx,
                p.id,
                String(usuario.id),
              ),
            );
          },
        );
      });
    } catch (e) {
      if (e instanceof Deshacer) return e.resultado as T;
      throw e;
    }
    throw new Error('La prueba debe terminar con rollback.');
  }
  const cargar = (
    s: AnalisisDatosService,
    usuarioId: string,
    nombre = 'Medición mañana.csv',
  ) => s.importar(csv, nombre, usuarioId, false, eleccion);

  it('guarda el CSV exacto, asociado a la importación y con huella verificable', async () => {
    await escenario(async (s, tx, programaId, usuarioId) => {
      const r = await cargar(s, usuarioId);
      expect(r.importacion.originalDisponible).toBe(true);
      expect(r.importacion.originalTamanoBytes).toBe(csv.length);
      const [o] = await tx
        .select()
        .from(schema.gasArchivosOriginales)
        .where(sql`programa_id=${programaId}`);
      expect(o.importacionId).toBe(r.importacion.id);
      expect(Buffer.from(o.contenido).equals(csv)).toBe(true);
      expect(o.sha256).toBe(createHash('sha256').update(csv).digest('hex'));
      const descargado = await s.descargarOriginal(r.importacion.id);
      expect(descargado.contenido.equals(csv)).toBe(true);
      expect(descargado.nombreArchivo).toBe('Medición mañana.csv');
      const resumen = await s.resumen();
      expect(resumen.importaciones[0].originalSha256).toBe(o.sha256);
      expect(JSON.stringify(resumen)).not.toContain('contenido');
      expect(JSON.stringify(resumen)).not.toContain(csv.toString('base64'));
    });
  });

  it('conserva cada XLSX del lote, incluso el export que solo aporta límites', async () => {
    await escenario(async (s, _tx, _p, usuarioId) => {
      const archivos: Array<{ nombreArchivo: string; buffer: Buffer }> = [];
      for (const [nombreArchivo, encabezado, fila] of [
        [
          'STEL.xlsx',
          [
            'Date/Time',
            'Device ID',
            'Sensor Type',
            'Sensor Reading',
            'Sensor Units',
          ],
          ['2026-10-28 06:00:00', 'BL-HU05', 'SO2', 1, 'ppm'],
        ],
        [
          'Device Log.xlsx',
          [
            'Date/Time',
            'Device ID',
            'Sensor 1 Type',
            'Sensor 1 Reading',
            'Sensor 1 Unit',
          ],
          ['2026-10-28 06:00:00', 'BL-HU05', 'SO2', 1, 'ppm'],
        ],
        [
          'DATA.xlsx',
          [
            'User_DateTime',
            'Unit_ID',
            'Sensor_1_Gas',
            'Sensor_1_Reading',
            'Sensor_1_Unit',
          ],
          ['2026-10-28 06:00:00', 'BL-HU05', 'SO2', 1, 'ppm'],
        ],
        [
          'TWA.xlsx',
          [
            'User',
            'Incident Date',
            'Sensor Type',
            'TWA Reading',
            'Units',
            'TWA Limit',
          ],
          ['BL-HU05', '2026-10-28 06:00:00', 'SO2', 1, 'ppm', 2],
        ],
      ] as const) {
        const wb = new ExcelJS.Workbook();
        const ws = wb.addWorksheet('Export');
        ws.addRow([...encabezado]);
        ws.addRow([...fila]);
        archivos.push({
          nombreArchivo,
          buffer: Buffer.from(await wb.xlsx.writeBuffer()),
        });
      }
      const r = await s.importarLote(archivos, usuarioId, false, [
        { clave: 'blackline:BL-HU05', registrar: true },
      ]);
      expect(r.archivos).toHaveLength(4);
      for (const a of r.archivos) {
        expect(a.error).toBeNull();
        expect(a.importacion?.originalDisponible).toBe(true);
        const descargado = await s.descargarOriginal(a.importacion!.id);
        expect(
          descargado.contenido.equals(
            archivos.find((f) => f.nombreArchivo === a.nombreArchivo)!.buffer,
          ),
        ).toBe(true);
      }
      expect(
        r.archivos.find((a) => a.nombreArchivo === 'TWA.xlsx')?.importacion
          ?.filasImportadas,
      ).toBe(0);
    });
  });

  it('eliminar registra usuario, IP y hora, conserva el original y la identidad del actor', async () => {
    await escenario(async (s, tx, _p, usuarioId) => {
      const { importacion: i } = await cargar(s, usuarioId);
      const antes = Date.now();
      await s.eliminarImportacion(i.id, usuarioId, '127.0.0.1');
      const despues = Date.now();
      const [historial] = await s.historialImportaciones();
      expect(historial).toMatchObject({
        importacionId: i.id,
        usuarioId,
        usuario: 'Líder HU05',
        nombreArchivo: i.nombreArchivo,
        originalDisponible: true,
        originalSha256: i.originalSha256,
      });
      expect(new Date(historial.fecha).getTime()).toBeGreaterThanOrEqual(
        antes - 1000,
      );
      expect(new Date(historial.fecha).getTime()).toBeLessThanOrEqual(
        despues + 1000,
      );
      const [audit] = await tx
        .select()
        .from(schema.auditoriaAcciones)
        .where(sql`registro_id=${i.id} AND accion='gas_importacion.eliminar'`);
      expect(audit.ipOrigen).toBe('127.0.0.1');
      const [original] = await tx
        .select()
        .from(schema.gasArchivosOriginales)
        .where(sql`id=${i.id}`);
      expect(original.importacionId).toBeNull();
      expect((await s.descargarOriginal(i.id)).contenido.equals(csv)).toBe(
        true,
      );
      await tx.execute(
        sql`UPDATE usuarios SET nombres='Renombrado' WHERE id=${usuarioId}`,
      );
      expect((await s.historialImportaciones())[0].usuario).toBe('Líder HU05');
      await expect(s.eliminarImportacion(i.id, usuarioId)).rejects.toThrow(
        /no encontrada/,
      );
      expect(await s.historialImportaciones()).toHaveLength(1);
    });
  });

  it('Limpiar todo registra cada importación y conserva todos sus originales', async () => {
    await escenario(async (s, tx, programaId, usuarioId) => {
      const a = await cargar(s, usuarioId, 'a.csv');
      const b = await cargar(s, usuarioId, 'b.csv');
      expect(await s.limpiarImportaciones(usuarioId, '127.0.0.1')).toEqual({
        eliminadas: 2,
      });
      expect((await s.resumen()).importaciones).toHaveLength(0);
      const historial = await s.historialImportaciones();
      expect(historial).toHaveLength(2);
      expect(
        historial.every(
          (h) => h.usuarioId === usuarioId && h.originalDisponible,
        ),
      ).toBe(true);
      expect(
        (await s.descargarOriginal(a.importacion.id)).contenido.equals(csv),
      ).toBe(true);
      expect(
        (await s.descargarOriginal(b.importacion.id)).contenido.equals(csv),
      ).toBe(true);
      expect(
        await tx
          .select()
          .from(schema.gasLecturas)
          .where(sql`programa_id=${programaId}`),
      ).toHaveLength(0);
    });
  });

  it('previsualizar o rechazar un archivo no persiste importaciones ni originales', async () => {
    await escenario(async (s, tx, programaId) => {
      const archivos = [{ buffer: csv, nombreArchivo: 'revision.csv' }];
      await s.revisarDetectores(archivos);
      await s.previsualizarLote(archivos, eleccion);
      await expect(
        s.importar(
          Buffer.from('CSV sin lecturas'),
          'invalido.csv',
          null,
          false,
          eleccion,
        ),
      ).rejects.toThrow();
      expect(
        await tx
          .select()
          .from(schema.gasArchivosOriginales)
          .where(sql`programa_id=${programaId}`),
      ).toHaveLength(0);
      expect((await s.resumen()).importaciones).toHaveLength(0);
    });
  });

  it('otro espacio no puede descargar, borrar ni consultar el historial del original', async () => {
    await escenario(async (s, tx, _p, usuarioId) => {
      const { importacion } = await cargar(s, usuarioId);
      await s.eliminarImportacion(importacion.id, usuarioId);
      const [otro] = await tx
        .insert(schema.programas)
        .values({
          codigo: `QA-OTRO-${randomUUID().slice(0, 8)}`,
          nombre: 'Otro espacio HU05',
          esDemo: true,
        })
        .returning();
      await programaContextoStorage.run(
        {
          id: otro.id,
          codigo: otro.codigo,
          esDemo: true,
          plantillaCodigo: null,
        },
        async () => {
          await expect(s.descargarOriginal(importacion.id)).rejects.toThrow(
            /No hay archivo original/,
          );
          await expect(
            s.eliminarImportacion(importacion.id, usuarioId),
          ).rejects.toThrow(/no encontrada/);
          expect(await s.historialImportaciones()).toHaveLength(0);
        },
      );
      expect(await s.historialImportaciones()).toHaveLength(1);
    });
  });

  it('si falla la auditoría no se elimina la importación ni se desasocia el original', async () => {
    await escenario(async (s, tx, programaId, usuarioId) => {
      const { importacion } = await cargar(s, usuarioId);
      await expect(
        s.eliminarImportacion(importacion.id, randomUUID()),
      ).rejects.toThrow();
      expect((await s.resumen()).importaciones).toHaveLength(1);
      expect(await s.historialImportaciones()).toHaveLength(0);
      const [original] = await tx
        .select()
        .from(schema.gasArchivosOriginales)
        .where(sql`programa_id=${programaId}`);
      expect(original.importacionId).toBe(importacion.id);
      expect(
        (await s.descargarOriginal(importacion.id)).contenido.equals(csv),
      ).toBe(true);
    });
  });

  it('si falla el guardado del original se deshacen importación, lecturas y alta del detector', async () => {
    await escenario(async (s, tx, programaId, usuarioId) => {
      const preparar = originales.prepararOriginal;
      const fallo = jest
        .spyOn(originales, 'prepararOriginal')
        .mockImplementation((buffer, nombre) => {
          const original = preparar(buffer, nombre);
          return { ...original, tamanoBytes: original.tamanoBytes + 1 };
        });
      try {
        await expect(cargar(s, usuarioId)).rejects.toThrow();
      } finally {
        fallo.mockRestore();
      }
      expect(
        await tx
          .select()
          .from(schema.gasImportaciones)
          .where(sql`programa_id=${programaId}`),
      ).toHaveLength(0);
      expect(
        await tx
          .select()
          .from(schema.gasArchivosOriginales)
          .where(sql`programa_id=${programaId}`),
      ).toHaveLength(0);
      expect(
        await tx
          .select()
          .from(schema.gasLecturas)
          .where(sql`programa_id=${programaId}`),
      ).toHaveLength(0);
      expect(
        await tx
          .select({ id: schema.equipos.id })
          .from(schema.equipos)
          .where(sql`programa_id=${programaId}`),
      ).toHaveLength(0);
    });
  });

  it('las importaciones antiguas se identifican sin original y su eliminación también queda auditada', async () => {
    await escenario(async (s, tx, programaId, usuarioId) => {
      const [i] = await tx
        .insert(schema.gasImportaciones)
        .values({ programaId, nombreArchivo: 'antiguo.csv', origen: 'crowcon' })
        .returning();
      expect((await s.resumen()).importaciones[0]).toMatchObject({
        originalDisponible: false,
        originalSha256: null,
        originalTamanoBytes: null,
      });
      await expect(s.descargarOriginal(i.id)).rejects.toThrow(
        /No hay archivo original/,
      );
      await s.eliminarImportacion(i.id, usuarioId);
      expect((await s.historialImportaciones())[0]).toMatchObject({
        importacionId: i.id,
        originalDisponible: false,
        usuarioId,
      });
    });
  });
});
