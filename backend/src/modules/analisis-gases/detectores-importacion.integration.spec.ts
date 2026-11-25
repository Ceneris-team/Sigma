import { randomUUID } from 'node:crypto';
import { config } from 'dotenv';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';
import * as ExcelJS from 'exceljs';
import * as schema from '../../db/schema';
import { programaContextoStorage } from '../../common/programa-contexto';
import { AnalisisDatosService } from './analisis-datos.service';
import { DetectoresImportacion } from './importacion/detectores-importacion';

config({ quiet: true });
const url = process.env.DATABASE_URL;
const local = url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
const describeSql = local ? describe : describe.skip;
class Deshacer extends Error { constructor(readonly resultado: unknown) { super('Rollback de HU-03'); } }
const archivoCsv = (nombreArchivo = 'turno.csv') => ({ nombreArchivo, buffer: Buffer.from(
  'Time,SO2 (ppm)\n23/10/2026 06:00:00,1\n23/10/2026 06:01:00,2\n23/10/2026 06:02:00,3') });

describeSql('HU-03 · catálogo e importación en PostgreSQL (rollback)', () => {
  let cx: ReturnType<typeof postgres>;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  beforeAll(() => { cx = postgres(url!, { max: 1, connect_timeout: 5 }); db = drizzle(cx, { schema }); });
  afterAll(async () => { await cx?.end(); });
  jest.setTimeout(60000);
  type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
  async function escenario<T>(fn: (servicio: AnalisisDatosService, tx: Tx, programaId: string) => Promise<T>): Promise<T> {
    try {
      await db.transaction(async (tx) => {
        const [p] = await tx.insert(schema.programas).values({ codigo: `QA-HU03-${randomUUID().slice(0, 8)}`,
          nombre: 'HU03 rollback', esDemo: true }).returning();
        await programaContextoStorage.run({ id: p.id, codigo: p.codigo, esDemo: true, plantillaCodigo: null }, async () => {
          throw new Deshacer(await fn(new AnalisisDatosService(tx), tx, p.id));
        });
      });
    } catch (e) { if (e instanceof Deshacer) return e.resultado as T; throw e; }
    throw new Error('La prueba debe deshacer la transacción.');
  }
  async function blackline(numeroSerie: string) {
    const archivos: Array<{ buffer: Buffer; nombreArchivo: string }> = [];
    for (const [nombreArchivo, encabezado, fila] of [
      ['STEL.xlsx', ['Date/Time', 'Device ID', 'Sensor Type', 'Sensor Reading', 'Sensor Units'], ['2026-10-23 06:00:00', numeroSerie, 'SO2', 1, 'ppm']],
      ['Device Log.xlsx', ['Date/Time', 'Device ID', 'Sensor 1 Type', 'Sensor 1 Reading', 'Sensor 1 Unit'], ['2026-10-23 06:00:00', numeroSerie, 'SO2', 1, 'ppm']],
      ['Device Report.xlsx', ['User_DateTime', 'Unit_ID', 'Sensor_1_Gas', 'Sensor_1_Reading', 'Sensor_1_Unit'], ['2026-10-23 06:00:00', numeroSerie, 'SO2', 1, 'ppm']],
    ] as const) {
      const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Export');
      ws.addRow([...encabezado]); ws.addRow([...fila]);
      archivos.push({ nombreArchivo, buffer: Buffer.from(await wb.xlsx.writeBuffer()) });
    }
    return archivos;
  }

  async function reporte(serie: string, conLectura: boolean, hora = '06:30:15') {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Export');
    ws.addRow(['User_DateTime', 'Event_Type', 'Unit_ID', 'Sensor_1_Gas', 'Sensor_1_Reading', 'Sensor_1_Unit']);
    ws.addRow([`2026-10-23 ${hora}`, 'Gas bump', serie]);
    if (conLectura) ws.addRow(['2026-10-23 06:00:00', 'Location', serie, 'SO2', 1, 'ppm']);
    return { nombreArchivo: 'Device Report.xlsx', buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
  }

  it('RG-036 · reconoce la serie del catálogo y actualiza su bump sin confirmar otro registro', async () => {
    await escenario(async (s, tx, programaId) => {
      const detector = await s.registrarDetector({ serie: 'QA-BL', marca: 'Blackline', modelo: 'G7c',
        fechaCalibracion: '2026-01-01', fechaVencimiento: '2026-12-31' });
      const archivos = (await blackline('qa-bl')).slice(0, 2);
      archivos.push(await reporte('qa-bl', true));
      expect((await s.revisarDetectores(archivos)).pendientes).toEqual([]);
      const resultado = await s.importarLote(archivos, null);
      expect(resultado.archivos).toHaveLength(3);
      expect(resultado.archivos.every((a) => a.error === null)).toBe(true);
      expect(await s.detectores()).toEqual([expect.objectContaining({
        ...detector, ultimoBump: '2026-10-23T06:30:15',
      })]);
      expect(await tx.select().from(schema.equipos).where(sql`programa_id = ${programaId}`)).toHaveLength(0);
    });
  });

  it('RG-037 · importa eventos solos por ambas rutas sin crear lecturas ni completar la cobertura', async () => {
    await escenario(async (s, tx, programaId) => {
      await tx.insert(schema.gasDetectores).values({ programaId, serie: 'QA-EV', marca: 'Blackline' });
      const archivo = await reporte(' qa-ev ', false);
      expect((await s.revisarDetectores([archivo])).pendientes).toEqual([]);
      const lote = await s.importarLote([archivo], null);
      expect(lote.archivos[0]).toMatchObject({ error: null, importacion: { filasImportadas: 0 } });
      expect(lote.cobertura.cubierto).toEqual([]);
      const anterior = await reporte('QA-EV', false, '05:00:00');
      await s.importar(anterior.buffer, anterior.nombreArchivo, null);
      expect(await s.detectores()).toEqual([expect.objectContaining({ serie: 'QA-EV', ultimoBump: '2026-10-23T06:30:15' })]);
      expect(await tx.select().from(schema.gasLecturas).where(sql`programa_id = ${programaId}`)).toHaveLength(0);
      expect(await tx.select().from(schema.gasArchivosOriginales).where(sql`programa_id = ${programaId}`)).toHaveLength(2);
      const [incompleto] = await blackline('QA-EV');
      await expect(s.importarLote([archivo, incompleto], null)).rejects.toThrow(/le falta/);
      const desconocido = await reporte('QA-NUEVO', false);
      expect((await s.revisarDetectores([desconocido])).pendientes).toEqual([expect.objectContaining({ numeroSerie: 'QA-NUEVO' })]);
      await expect(s.importarLote([desconocido], null)).rejects.toThrow(/Confirma su registro/);
    });
  });

  it('revisar o rechazar Crowcon sin serie no registra equipos ni lecturas', async () => {
    await escenario(async (s, tx, programaId) => {
      const revision = await s.revisarDetectores([archivoCsv()]);
      expect(revision.pendientes).toHaveLength(1);
      expect(await new DetectoresImportacion(tx).catalogo()).toHaveLength(0);
      await expect(s.importarLote([archivoCsv()], null)).rejects.toThrow(/Selecciona un detector/);
      expect(await new DetectoresImportacion(tx).catalogo()).toHaveLength(0);
      expect(await tx.select().from(schema.gasLecturas).where(sql`programa_id = ${programaId}`)).toHaveLength(0);
    });
  });
  it('dos CSV con nombres distintos reúnen lecturas y procedencias bajo una serie', async () => {
    await escenario(async (s, tx, programaId) => {
      const r = await s.importarLote([archivoCsv('lunes.csv'), archivoCsv('renombrado.csv')], null, false, [
        { clave: 'archivo:0', numeroSerie: 'CW-HU03', registrar: true },
        { clave: 'archivo:1', numeroSerie: 'cw-hu03', registrar: true },
      ]);
      expect(r.archivos.every((a) => a.error === null)).toBe(true);
      const lecturas = await tx.select().from(schema.gasLecturas).where(sql`programa_id = ${programaId}`);
      expect(lecturas).toHaveLength(3);
      expect(new Set(lecturas.map((f) => f.equipo))).toEqual(new Set(['CW-HU03']));
      const [fuentes] = await tx.execute(sql`SELECT count(*)::int AS n FROM gas_lectura_fuentes f
        JOIN gas_importaciones i ON i.id=f.importacion_id WHERE i.programa_id=${programaId}`);
      expect(fuentes.n).toBe(6);
      const catalogo = await new DetectoresImportacion(tx).catalogo();
      expect(catalogo).toHaveLength(1);
      expect(catalogo[0]).toMatchObject({ numeroSerie: 'CW-HU03', marca: 'Crowcon', activo: true });
      const [auditoria] = await tx.execute(sql`SELECT count(*)::int AS n FROM auditoria_acciones
        WHERE registro_id=${catalogo[0].id} AND accion='equipo.crear_importacion'`);
      expect(auditoria.n).toBe(1);
      // Una importación posterior puede elegir el detector, sin volver a registrarlo.
      await s.importar(archivoCsv().buffer, 'martes.csv', null, false, [{ clave: 'archivo:0', equipoId: catalogo[0].id }]);
      expect(await new DetectoresImportacion(tx).catalogo()).toHaveLength(1);
    });
  });
  it('varios CSV permiten seleccionar detectores distintos y no mezclan sus lecturas', async () => {
    await escenario(async (s, tx, programaId) => {
      await s.importarLote([archivoCsv('a.csv'), archivoCsv('b.csv')], null, false, [
        { clave: 'archivo:0', numeroSerie: 'CW-A', registrar: true },
        { clave: 'archivo:1', numeroSerie: 'CW-B', registrar: true }]);
      const rows = await tx.select().from(schema.gasLecturas).where(sql`programa_id = ${programaId}`);
      expect(rows).toHaveLength(6);
      expect(new Set(rows.map((f) => f.equipo))).toEqual(new Set(['CW-A', 'CW-B']));
    });
  });
  it('Blackline nuevo ofrece el alta; después identifica los tres exports automáticamente', async () => {
    await escenario(async (s, tx, programaId) => {
      const archivos = await blackline('BL-HU03');
      expect((await s.revisarDetectores(archivos)).pendientes).toHaveLength(1);
      await expect(s.importarLote(archivos, null)).rejects.toThrow(/Confirma su registro/);
      expect(await new DetectoresImportacion(tx).catalogo()).toHaveLength(0);
      await s.importarLote(archivos, null, false, [{ clave: 'blackline:BL-HU03', registrar: true }]);
      expect((await s.revisarDetectores(archivos)).pendientes).toEqual([]);
      await s.importarLote(archivos.map((a) => ({ ...a, nombreArchivo: `otro-${a.nombreArchivo}` })), null);
      expect(await new DetectoresImportacion(tx).catalogo()).toHaveLength(1);
      const rows = await tx.select().from(schema.gasLecturas).where(sql`programa_id = ${programaId}`);
      expect(rows).toHaveLength(1);
      expect(rows[0].equipo).toBe('BL-HU03');
    });
  });
  it('un UUID de otro espacio no permite importar ni modificar su catálogo', async () => {
    await escenario(async (s, tx) => {
      const [otro] = await tx.insert(schema.programas).values({ nombre: 'Otro demo HU03',
        codigo: `QA-OTRO-${randomUUID().slice(0, 8)}`, esDemo: true }).returning();
      const [tipo] = await tx.execute(sql`INSERT INTO tipos_equipo (nombre, programa_id)
        VALUES ('Detector de gases', ${otro.id}) RETURNING id`);
      const [equipo] = await tx.insert(schema.equipos).values({ numeroSerie: 'CW-AJENO', marca: 'Crowcon',
        tipoEquipoId: String(tipo.id), programaId: otro.id }).returning();
      const [detector] = await tx.insert(schema.gasDetectores).values({
        programaId: otro.id, serie: 'CW-CATALOGO-AJENO', marca: 'Crowcon',
      }).returning();
      expect((await s.revisarDetectores([archivoCsv()])).catalogo).toHaveLength(0);
      for (const id of [equipo.id, detector.id]) {
        await expect(s.importarLote([archivoCsv()], null, false, [{ clave: 'archivo:0', equipoId: id }]))
          .rejects.toThrow(/este espacio/);
      }
    });
  });
  it('el alta de un detector se deshace si falla la transacción que guarda sus lecturas', async () => {
    await escenario(async (s, tx, programaId) => {
      // La FK de auditoría rechaza un usuario inexistente después de insertar el equipo.
      await expect(s.importarLote([archivoCsv()], randomUUID(), false,
        [{ clave: 'archivo:0', numeroSerie: 'CW-ROLLBACK', registrar: true }])).rejects.toThrow();
      expect(await new DetectoresImportacion(tx).catalogo()).toHaveLength(0);
      const rows = await tx.select().from(schema.gasLecturas).where(sql`programa_id = ${programaId}`);
      expect(rows).toHaveLength(0);
    });
  });
});
