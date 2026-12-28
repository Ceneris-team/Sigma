import { randomUUID } from 'node:crypto';
import { hashLectura } from './importacion/parsers/analisis-datos-parseo-comun';
import { config } from 'dotenv';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as ExcelJS from 'exceljs';
import * as schema from '../../db/schema';
import { programaContextoStorage } from '../../common/programa-contexto';
import { AnalisisDatosService } from './analisis-datos.service';

config({ quiet: true });
const url = process.env.DATABASE_URL;
const local =
  url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
const conBase = local ? describe : describe.skip;

async function blackline(serie = 'SS21-X-AMB', minutos = 1) {
  const archivos: Array<{ buffer: Buffer; nombreArchivo: string }> = [];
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
      ['2026-11-25 06:00:00', serie, 'SO2', 1, 'ppm'],
    ],
    [
      'DeviceLog.xlsx',
      [
        'Date/Time',
        'Device ID',
        'Sensor 1 Type',
        'Sensor 1 Reading',
        'Sensor 1 Unit',
      ],
      ['2026-11-25 06:00:00', serie, 'SO2', 1, 'ppm'],
    ],
    [
      'DeviceReport.xlsx',
      [
        'User_DateTime',
        'Unit_ID',
        'Sensor_1_Gas',
        'Sensor_1_Reading',
        'Sensor_1_Unit',
      ],
      ['2026-11-25 06:00:00', serie, 'SO2', 1, 'ppm'],
    ],
  ] as const) {
    const libro = new ExcelJS.Workbook();
    const hoja = libro.addWorksheet('Export');
    hoja.addRow([...encabezado]);
    for (let i = 0; i < minutos; i++) {
      hoja.addRow([
        `2026-11-25 06:${String(i).padStart(2, '0')}:00`,
        ...fila.slice(1),
      ]);
    }
    archivos.push({
      nombreArchivo,
      buffer: Buffer.from(await libro.xlsx.writeBuffer()),
    });
  }
  return archivos;
}

conBase(
  'SS-21 / SS-302: resolver ambigüedad sin el módulo Equipos (SQL real)',
  () => {
    jest.setTimeout(60000);
    it('muestra los duplicados, bloquea con 409, permite desactivar uno y continúa sin tocar lecturas previas', async () => {
      const cx = postgres(url!, { max: 1, onnotice: () => {} });
      const db = drizzle(cx, { schema });
      const rollback = new Error('Rollback SS-21');
      try {
        await db.transaction(async (tx) => {
          const [p] = await tx
            .insert(schema.programas)
            .values({
              codigo: `SS21-${randomUUID().slice(0, 8)}`,
              nombre: 'SS21 prueba',
            })
            .returning();
          const [ajeno] = await tx
            .insert(schema.programas)
            .values({
              codigo: `SS21-${randomUUID().slice(0, 8)}`,
              nombre: 'Otro espacio',
            })
            .returning();
          const [tipo] = await tx
            .insert(schema.tiposEquipo)
            .values({ programaId: p.id, nombre: 'Detector de gases SS21' })
            .returning();
          const [tipoAjeno] = await tx
            .insert(schema.tiposEquipo)
            .values({ programaId: ajeno.id, nombre: 'Detector de gases SS21' })
            .returning();
          const [a, b, tercero] = await tx
            .insert(schema.equipos)
            .values([
              {
                programaId: p.id,
                tipoEquipoId: tipo.id,
                numeroSerie: 'SS21-X-AMB',
                marca: 'Blackline',
                nombreModelo: 'G7-A',
                activo: false,
              },
              {
                programaId: p.id,
                tipoEquipoId: tipo.id,
                numeroSerie: 'ss21 x amb ',
                marca: 'Blackline',
                nombreModelo: 'G7-B',
              },
              {
                programaId: ajeno.id,
                tipoEquipoId: tipoAjeno.id,
                numeroSerie: 'SS21-X-AMB',
                marca: 'Blackline',
              },
            ])
            .returning();
          const [rol] = await tx
            .insert(schema.roles)
            .values({
              nombre: `ss21_${randomUUID().replace(/-/g, '')}`,
              etiqueta: 'Actor SS21',
            })
            .returning();
          const [actor] = await tx
            .insert(schema.usuarios)
            .values({
              programaId: p.id,
              rolId: rol.id,
              nombres: 'Actor',
              apellidos: 'SS21',
              email: `${randomUUID()}@sigma.test`,
              passwordHash: 'inutilizable-prueba',
            })
            .returning();
          await programaContextoStorage.run(
            {
              id: p.id,
              codigo: p.codigo,
              esDemo: false,
              plantillaCodigo: null,
            },
            async () => {
              const s = new AnalisisDatosService(tx);
              const archivos = await blackline();
              const primera = await s.importarLote(archivos, actor.id);
              expect(primera.archivos.every((f) => f.error === null)).toBe(
                true,
              );
              await tx
                .update(schema.equipos)
                .set({ activo: true })
                .where(eq(schema.equipos.id, a.id));
              const revision = await s.revisarDetectores(archivos);
              expect(revision.pendientes[0].motivo).toBe('ambiguo');
              expect(revision.catalogo.map((d) => d.id)).toEqual(
                expect.arrayContaining([a.id, b.id]),
              );
              expect(revision.catalogo.some((d) => d.id === tercero.id)).toBe(
                false,
              );
              await expect(
                s.importarLote(archivos, actor.id),
              ).rejects.toMatchObject({
                response: { code: 'DETECTOR_AMBIGUO' },
              });
              await expect(
                s.desactivarDetectorDuplicado(tercero.id, actor.id),
              ).rejects.toMatchObject({ status: 404 });
              await expect(
                s.desactivarDetectorDuplicado(b.id, null),
              ).rejects.toMatchObject({ status: 401 });
              const antes = await tx
                .select()
                .from(schema.gasLecturas)
                .where(eq(schema.gasLecturas.programaId, p.id));
              expect(antes).toHaveLength(1);
              await s.desactivarDetectorDuplicado(b.id, actor.id);
              expect(
                await tx
                  .select()
                  .from(schema.gasLecturas)
                  .where(eq(schema.gasLecturas.programaId, p.id)),
              ).toEqual(antes);
              const filas = await tx.select().from(schema.equipos);
              expect(filas.find((d) => d.id === b.id)?.activo).toBe(false);
              expect(filas.find((d) => d.id === a.id)?.activo).toBe(true);
              expect(filas.find((d) => d.id === tercero.id)?.activo).toBe(true);
              await expect(
                s.desactivarDetectorDuplicado(a.id, actor.id),
              ).rejects.toMatchObject({ status: 409 });
              const [evento] = await tx
                .select()
                .from(schema.auditoriaAcciones)
                .where(
                  eq(
                    schema.auditoriaAcciones.accion,
                    'gas_detector.desactivar_duplicado',
                  ),
                );
              expect(evento).toMatchObject({
                usuarioId: actor.id,
                registroId: b.id,
                datosAntes: { activo: true },
                datosDespues: { activo: false },
              });
              expect(evento.createdAt).toBeDefined();
              expect((await s.revisarDetectores(archivos)).pendientes).toEqual(
                [],
              );
              const resultado = await s.importarLote(archivos, actor.id);
              expect(resultado.archivos).toHaveLength(3);
              expect(resultado.archivos.every((f) => f.error === null)).toBe(
                true,
              );
              const lecturas = await tx
                .select()
                .from(schema.gasLecturas)
                .where(eq(schema.gasLecturas.programaId, p.id));
              expect(lecturas).toHaveLength(1);
              expect(lecturas[0].id).toBe(antes[0].id);
              expect(lecturas[0].equipo).toBe('ss21 x amb');
              const [stel] = await blackline('SS21 X AMB');
              const [, log, reporte] = await blackline('SS21XAMB');
              const lote = [stel, log, reporte];
              expect((await s.revisarDetectores(lote)).pendientes).toEqual([]);
              const repetido = await s.importarLote(lote, actor.id);
              expect(
                repetido.archivos.every(
                  (f) =>
                    f.error === null && f.importacion?.filasImportadas === 0,
                ),
              ).toBe(true);
              expect(
                await tx
                  .select()
                  .from(schema.equipos)
                  .where(eq(schema.equipos.programaId, p.id)),
              ).toHaveLength(2);
              expect(
                await tx
                  .select()
                  .from(schema.gasLecturas)
                  .where(eq(schema.gasLecturas.programaId, p.id)),
              ).toHaveLength(1);

              // CP-464: la serie activa también tenía lecturas antes de resolver.
              const previa = lecturas[0];
              const historicas = [a.numeroSerie, previa.equipo].flatMap(
                (equipo, idx) =>
                  Array.from({ length: 31 }, (_, i) => {
                    const fechaLocal = `2026-11-${24 + idx}T06:${String(i).padStart(2, '0')}:00`;
                    return {
                      ...previa,
                      id: undefined,
                      equipo,
                      fechaLocal,
                      hash: hashLectura(
                        previa.gas,
                        equipo,
                        fechaLocal,
                        Number(previa.valor),
                        previa.unidad,
                      ),
                    };
                  }),
              );
              const otras = await tx
                .insert(schema.gasLecturas)
                .values(historicas.filter((f) => f.hash !== previa.hash))
                .returning();
              expect(otras).toHaveLength(61);
              const reproceso = await s.importarLote(
                await blackline('SS21XAMB', 31),
                actor.id,
                true,
              );
              const finales = await tx
                .select()
                .from(schema.gasLecturas)
                .where(eq(schema.gasLecturas.programaId, p.id));
              expect(finales).toHaveLength(62);
              expect(finales.map((f) => f.id).sort()).toEqual(
                [previa, ...otras].map((f) => f.id).sort(),
              );
              expect(
                reproceso.archivos.every(
                  (f) =>
                    f.error === null && f.importacion?.filasImportadas === 0,
                ),
              ).toBe(true);
              await s.importarLote(
                await blackline('SS21XAMB', 32),
                actor.id,
                true,
              );
              const mixtas = await tx
                .select()
                .from(schema.gasLecturas)
                .where(eq(schema.gasLecturas.programaId, p.id));
              expect(mixtas).toHaveLength(63);
              expect(
                mixtas.find((f) => f.fechaLocal.endsWith('06:31:00'))?.equipo,
              ).toBe(a.numeroSerie);
            },
          );
          throw rollback;
        });
      } catch (e) {
        if (e !== rollback) throw e;
      } finally {
        await cx.end();
      }
    });
  },
);
