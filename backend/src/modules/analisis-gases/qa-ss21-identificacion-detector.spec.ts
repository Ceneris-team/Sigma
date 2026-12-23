/**
 * QA · SS-21 (SS HU-19) · Ronda 1 · develop eb49e132 (HU-19 llega en af03f387).
 * Identificación del detector al importar y asociación de registros, contra PostgreSQL real.
 * Cada caso corre en un programa de usar y tirar dentro de una transacción que se deshace
 * (marco §6); al final se comprueba que no quedó nada con el prefijo QA-SS21.
 *
 * `it.failing` en verde = el defecto sigue (marco §6).
 */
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
const local =
  url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
const describeSql = local ? describe : describe.skip;
class Deshacer extends Error {
  constructor(readonly resultado: unknown) {
    super('Rollback QA-SS21');
  }
}

type Archivo = { nombreArchivo: string; buffer: Buffer };
/**
 * Los tres exports de Blackline (STEL, Device Log, Device Report), que se suben juntos.
 * Una fila por [serie, hora, valor] en cada archivo; el prefijo cambia el nombre de los tres.
 */
async function deviceLog(
  filas: Array<[string, string, number]>,
  prefijo = '',
): Promise<Archivo[]> {
  const formatos = [
    [
      'STEL.xlsx',
      [
        'Date/Time',
        'Device ID',
        'Sensor Type',
        'Sensor Reading',
        'Sensor Units',
      ],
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
    ],
    [
      'Device Report.xlsx',
      [
        'User_DateTime',
        'Unit_ID',
        'Sensor_1_Gas',
        'Sensor_1_Reading',
        'Sensor_1_Unit',
      ],
    ],
  ] as const;
  const out: Archivo[] = [];
  for (const [nombre, encabezado] of formatos) {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Export');
    ws.addRow([...encabezado]);
    for (const [serie, hora, valor] of filas)
      ws.addRow([`2026-10-23 ${hora}`, serie, 'SO2', valor, 'ppm']);
    out.push({
      nombreArchivo: prefijo + nombre,
      buffer: Buffer.from(await wb.xlsx.writeBuffer()),
    });
  }
  return out;
}
/** CSV de Crowcon: no trae la serie del equipo. */
const crowcon = (nombreArchivo = 'turno.csv', base = 1): Archivo => ({
  nombreArchivo,
  buffer: Buffer.from(
    `Time,SO2 (ppm)\n23/10/2026 06:00:00,${base}\n23/10/2026 06:01:00,${base + 1}\n23/10/2026 06:02:00,${base + 2}`,
  ),
});

describeSql(
  'SS-21 / HU-19 · QA · identificación del detector (PostgreSQL)',
  () => {
    let cx: ReturnType<typeof postgres>;
    let db: ReturnType<typeof drizzle<typeof schema>>;
    beforeAll(() => {
      cx = postgres(url!, { max: 1, connect_timeout: 5, onnotice: () => {} });
      db = drizzle(cx, { schema });
    });
    afterAll(async () => {
      const [resto] = await db.execute(
        sql`SELECT count(*)::int AS n FROM programas WHERE codigo LIKE 'QA-SS21-%'`,
      );
      await cx?.end();
      expect(resto.n).toBe(0);
    });
    jest.setTimeout(60000);
    type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
    type Ctx = {
      s: AnalisisDatosService;
      tx: Tx;
      programaId: string;
      otroPrograma: () => Promise<string>;
      equipo: (
        programaId: string,
        serie: string,
        marca: string | null,
        activo?: boolean,
      ) => Promise<string>;
      contar: (tabla: string, programaId: string) => Promise<number>;
      lecturas: (
        programaId: string,
      ) => Promise<Array<{ equipo: string; hash: string }>>;
    };

    async function escenario<T>(fn: (c: Ctx) => Promise<T>): Promise<T> {
      try {
        await db.transaction(async (tx) => {
          const [p] = await tx
            .insert(schema.programas)
            .values({
              codigo: `QA-SS21-${randomUUID().slice(0, 8)}`,
              nombre: 'QA SS-21 rollback',
              esDemo: true,
            })
            .returning();
          const tipos = new Map<string, string>();
          const ctx: Ctx = {
            s: new AnalisisDatosService(tx),
            tx,
            programaId: p.id,
            otroPrograma: async () => {
              const [o] = await tx
                .insert(schema.programas)
                .values({
                  codigo: `QA-SS21-B-${randomUUID().slice(0, 8)}`,
                  nombre: 'QA SS-21 otro programa',
                  esDemo: true,
                })
                .returning();
              return o.id;
            },
            equipo: async (programaId, serie, marca, activo = true) => {
              let tipo = tipos.get(programaId);
              if (!tipo) {
                const [t] = await tx.execute(
                  sql`INSERT INTO tipos_equipo (nombre, programa_id) VALUES ('Detector de gases', ${programaId}) RETURNING id`,
                );
                tipo = String(t.id);
                tipos.set(programaId, tipo);
              }
              const [e] = await tx
                .insert(schema.equipos)
                .values({
                  numeroSerie: serie,
                  marca,
                  activo,
                  tipoEquipoId: tipo,
                  programaId,
                })
                .returning();
              return e.id;
            },
            contar: async (tabla, programaId) => {
              const [r] = await tx.execute(
                sql`SELECT count(*)::int AS n FROM ${sql.identifier(tabla)} WHERE programa_id = ${programaId}`,
              );
              return Number(r.n);
            },
            lecturas: async (programaId) =>
              await tx
                .select()
                .from(schema.gasLecturas)
                .where(sql`programa_id = ${programaId}`),
          };
          await programaContextoStorage.run(
            { id: p.id, codigo: p.codigo, esDemo: true, plantillaCodigo: null },
            async () => {
              throw new Deshacer(await fn(ctx));
            },
          );
        });
      } catch (e) {
        if (e instanceof Deshacer) return e.resultado as T;
        throw e;
      }
      throw new Error('La prueba debe deshacer la transacción.');
    }

    describe('CP-371 · serie conocida: se identifica por el contenido, no por el nombre, y usa la serie canónica', () => {
      it('Blackline « qa-bl21 » en un archivo con nombre arbitrario se asocia a QA-BL21 sin pedir nada', async () => {
        await escenario(async ({ s, programaId, equipo, contar, lecturas }) => {
          await equipo(programaId, 'QA-BL21', 'Blackline');
          const archivo = await deviceLog(
            [[' qa-bl21 ', '06:00:00', 1]],
            'cualquier-nombre-',
          );
          const revision = await s.revisarDetectores(archivo);
          expect(revision.pendientes).toEqual([]);
          const r = await s.importarLote(archivo, null);
          expect(r.archivos[0].error).toBeNull();
          const filas = await lecturas(programaId);
          expect(filas).toHaveLength(1);
          expect(filas[0].equipo).toBe('QA-BL21');
          expect(await contar('equipos', programaId)).toBe(1);
        });
      });
    });

    describe('CP-372 · renombrar el archivo conserva la identidad; elegir otro detector la distingue', () => {
      it('Blackline y Crowcon renombrados no duplican lecturas; otro detector sí genera registros propios', async () => {
        await escenario(async ({ s, programaId, equipo, lecturas }) => {
          await equipo(programaId, 'QA-BL72', 'Blackline');
          const a = await equipo(programaId, 'QA-CW-A', 'Crowcon');
          const b = await equipo(programaId, 'QA-CW-B', 'Crowcon');
          const bl = await deviceLog([['QA-BL72', '06:00:00', 1]], 'lunes-');
          await s.importarLote(bl, null);
          await s.importarLote(
            bl.map((a) => ({
              ...a,
              nombreArchivo: 'renombrado-' + a.nombreArchivo,
            })),
            null,
          );
          expect(
            (await lecturas(programaId)).filter((f) => f.equipo === 'QA-BL72'),
          ).toHaveLength(1);

          await s.importarLote([crowcon('a.csv')], null, false, [
            { clave: 'archivo:0', equipoId: a },
          ]);
          await s.importarLote([crowcon('a-renombrado.csv')], null, false, [
            { clave: 'archivo:0', equipoId: a },
          ]);
          const deA = (await lecturas(programaId)).filter(
            (f) => f.equipo === 'QA-CW-A',
          );
          expect(deA).toHaveLength(3);

          await s.importarLote([crowcon('a.csv')], null, false, [
            { clave: 'archivo:0', equipoId: b },
          ]);
          const deB = (await lecturas(programaId)).filter(
            (f) => f.equipo === 'QA-CW-B',
          );
          expect(deB).toHaveLength(3);
          const hashesA = new Set(deA.map((f) => f.hash));
          expect(deB.some((f) => hashesA.has(f.hash))).toBe(false);
        });
      });
    });

    describe('CP-373 · los registros quedan asociados a su detector, sin mezclarse', () => {
      it('un Device Log con dos series y un CSV Crowcon reparten lecturas y fuentes por detector', async () => {
        await escenario(async ({ s, tx, programaId, equipo, lecturas }) => {
          await equipo(programaId, 'QA-BL-1', 'Blackline');
          await equipo(programaId, 'QA-BL-2', 'Blackline');
          const cw = await equipo(programaId, 'QA-CW-3', 'Crowcon');
          const log = await deviceLog([
            ['qa-bl-1', '06:00:00', 1],
            ['QA-BL-2', '06:00:00', 5],
            ['QA-BL-1', '06:01:00', 2],
          ]);
          expect(
            (await s.revisarDetectores([...log, crowcon()])).pendientes,
          ).toEqual([
            expect.objectContaining({ clave: 'archivo:3', numeroSerie: null }),
          ]);
          const r = await s.importarLote([...log, crowcon()], null, false, [
            { clave: 'archivo:3', equipoId: cw },
          ]);
          expect(r.archivos.every((a) => a.error === null)).toBe(true);
          const filas = await lecturas(programaId);
          const por = (e: string) => filas.filter((f) => f.equipo === e).length;
          expect([por('QA-BL-1'), por('QA-BL-2'), por('QA-CW-3')]).toEqual([
            2, 1, 3,
          ]);
          expect(filas).toHaveLength(6);
          const [fuentes] =
            await tx.execute(sql`SELECT count(*)::int AS n FROM gas_lectura_fuentes f
          JOIN gas_importaciones i ON i.id = f.importacion_id WHERE i.programa_id = ${programaId}`);
          // 3 lecturas Blackline × 3 exports + 3 lecturas Crowcon × 1 CSV.
          expect(Number(fuentes.n)).toBe(12);
        });
      });
    });

    describe('CP-374 · sin coincidencia: se muestra, exige confirmar y no deja cambiar la serie', () => {
      it('serie nueva de Blackline: pendiente → 409 sin confirmar → 400 al reemplazarla → alta y luego automática', async () => {
        await escenario(async ({ s, tx, programaId, contar }) => {
          const log = await deviceLog([['QA-NUEVO-74', '06:00:00', 1]]);
          const rev = await s.revisarDetectores(log);
          expect(rev.pendientes).toEqual([
            expect.objectContaining({
              clave: 'blackline:QA-NUEVO-74',
              numeroSerie: 'QA-NUEVO-74',
            }),
          ]);
          expect(rev.pendientes[0]).not.toHaveProperty('motivo');
          await expect(s.importarLote(log, null)).rejects.toMatchObject({
            response: { code: 'DETECTOR_NO_REGISTRADO' },
          });
          await expect(
            s.importarLote(log, null, false, [
              {
                clave: 'blackline:QA-NUEVO-74',
                numeroSerie: 'OTRA-SERIE',
                registrar: true,
              },
            ]),
          ).rejects.toThrow(/no se puede reemplazar/);
          await expect(
            s.importarLote(log, null, false, [
              { clave: 'blackline:QA-NUEVO-74', equipoId: randomUUID() },
            ]),
          ).rejects.toThrow(/no se puede reemplazar/);
          expect(await contar('equipos', programaId)).toBe(0);
          expect(await contar('gas_lecturas', programaId)).toBe(0);

          await s.importarLote(log, null, false, [
            { clave: 'blackline:QA-NUEVO-74', registrar: true },
          ]);
          expect((await s.revisarDetectores(log)).pendientes).toEqual([]);
          const cat = await new DetectoresImportacion(tx).catalogo();
          expect(cat).toEqual([
            expect.objectContaining({
              numeroSerie: 'QA-NUEVO-74',
              activo: true,
            }),
          ]);
          expect(await contar('gas_lecturas', programaId)).toBe(1);
        });
      });
    });

    describe('CP-375 · Crowcon sin serie: se resuelve eligiendo o registrando; nunca desde el nombre', () => {
      it('sin elección → 409 DETECTOR_REQUERIDO; el nombre del CSV no crea identidad; alta con serie escrita', async () => {
        await escenario(async ({ s, tx, programaId, contar, lecturas }) => {
          const archivo = crowcon('QA-CW-NOMBRE.csv');
          expect((await s.revisarDetectores([archivo])).pendientes).toEqual([
            expect.objectContaining({
              clave: 'archivo:0',
              numeroSerie: null,
              origen: 'crowcon',
            }),
          ]);
          await expect(s.importarLote([archivo], null)).rejects.toMatchObject({
            response: { code: 'DETECTOR_REQUERIDO' },
          });
          await expect(
            s.importarLote([archivo], null, false, [
              { clave: 'archivo:0', registrar: true, numeroSerie: '   ' },
            ]),
          ).rejects.toThrow();
          expect(await contar('equipos', programaId)).toBe(0);
          await s.importarLote([archivo], null, false, [
            { clave: 'archivo:0', registrar: true, numeroSerie: ' QA-CW-75 ' },
          ]);
          const cat = await new DetectoresImportacion(tx).catalogo();
          expect(cat.map((d) => d.numeroSerie)).toEqual(['QA-CW-75']);
          expect(
            new Set((await lecturas(programaId)).map((f) => f.equipo)),
          ).toEqual(new Set(['QA-CW-75']));
        });
      });
    });

    describe('CP-376 · ambigüedad: se muestra, bloquea y se resuelve corrigiendo el catálogo', () => {
      it('dos activos con la misma serie normalizada → motivo ambiguo y 409; al desactivar uno se importa', async () => {
        await escenario(
          async ({ s, tx, programaId, equipo, contar, lecturas }) => {
            const uno = await equipo(programaId, 'QA-AMB', 'Blackline');
            const dos = await equipo(programaId, 'qa-amb ', 'Blackline');
            const log = await deviceLog([['QA-AMB', '06:00:00', 1]]);
            const rev = await s.revisarDetectores(log);
            expect(rev.pendientes).toEqual([
              expect.objectContaining({
                numeroSerie: 'QA-AMB',
                motivo: 'ambiguo',
              }),
            ]);
            await expect(s.importarLote(log, null)).rejects.toMatchObject({
              response: { code: 'DETECTOR_AMBIGUO' },
            });
            await expect(
              s.importarLote(log, null, false, [
                { clave: 'blackline:QA-AMB', registrar: true },
              ]),
            ).rejects.toMatchObject({ response: { code: 'DETECTOR_AMBIGUO' } });
            // Crowcon sin serie que elige uno de los duplicados tampoco lo resuelve.
            await tx.execute(
              sql`UPDATE equipos SET marca = NULL WHERE id IN (${uno}, ${dos})`,
            );
            await expect(
              s.importarLote([crowcon()], null, false, [
                { clave: 'archivo:0', equipoId: uno },
              ]),
            ).rejects.toMatchObject({ response: { code: 'DETECTOR_AMBIGUO' } });
            expect(await contar('gas_lecturas', programaId)).toBe(0);
            expect(await contar('equipos', programaId)).toBe(2);

            // Corrección del catálogo y nueva revisión.
            await tx.execute(
              sql`UPDATE equipos SET activo = false, marca = 'Blackline' WHERE id = ${dos}`,
            );
            await tx.execute(
              sql`UPDATE equipos SET marca = 'Blackline' WHERE id = ${uno}`,
            );
            expect((await s.revisarDetectores(log)).pendientes).toEqual([]);
            await s.importarLote(log, null);
            expect((await lecturas(programaId)).map((f) => f.equipo)).toEqual([
              'QA-AMB',
            ]);
          },
        );
      });
    });

    describe('CP-377 · inactivo u otra marca: se rechaza; un inactivo no oculta la única activa', () => {
      it('solo inactivo o de otra marca → pendiente sin motivo y alta rechazada; inactivo + activo → se identifica', async () => {
        await escenario(async ({ s, programaId, equipo, contar, lecturas }) => {
          await equipo(programaId, 'QA-INA', 'Blackline', false);
          await equipo(programaId, 'QA-CWM', 'Crowcon');
          for (const serie of ['QA-INA', 'QA-CWM']) {
            const log = await deviceLog([[serie, '06:00:00', 1]]);
            const rev = await s.revisarDetectores(log);
            expect(rev.pendientes).toEqual([
              expect.objectContaining({ numeroSerie: serie }),
            ]);
            expect(rev.pendientes[0]).not.toHaveProperty('motivo');
            await expect(
              s.importarLote(log, null, false, [
                { clave: `blackline:${serie}`, registrar: true },
              ]),
            ).rejects.toThrow(/inactivo o pertenece a otra marca/);
          }
          expect(await contar('equipos', programaId)).toBe(2);
          await equipo(programaId, 'qa-ina', 'Blackline', true);
          const log = await deviceLog([['QA-INA', '06:00:00', 1]]);
          expect((await s.revisarDetectores(log)).pendientes).toEqual([]);
          await s.importarLote(log, null);
          expect((await lecturas(programaId)).map((f) => f.equipo)).toEqual([
            'qa-ina',
          ]);
        });
      });
    });

    describe('CP-378 · lote parcial, elección ajena o cancelación: no quedan altas ni lecturas', () => {
      it('resolver solo una de dos series rechaza todo el lote; revisar no escribe; la clave ajena da 400', async () => {
        await escenario(async ({ s, programaId, contar }) => {
          const log = await deviceLog([
            ['QA-P-1', '06:00:00', 1],
            ['QA-P-2', '06:00:00', 2],
          ]);
          expect(
            (await s.revisarDetectores([...log, crowcon()])).pendientes,
          ).toHaveLength(3);
          await expect(
            s.importarLote([...log, crowcon()], null, false, [
              { clave: 'blackline:QA-P-1', registrar: true },
              { clave: 'archivo:3', registrar: true, numeroSerie: 'QA-P-CW' },
            ]),
          ).rejects.toMatchObject({
            response: { code: 'DETECTOR_NO_REGISTRADO' },
          });
          await expect(
            s.importarLote(log, null, false, [
              { clave: 'blackline:QA-P-1', registrar: true },
              { clave: 'blackline:QA-P-2', registrar: true },
              { clave: 'archivo:9', registrar: true, numeroSerie: 'X' },
            ]),
          ).rejects.toThrow(/no corresponde a los archivos del lote/);
          for (const t of [
            'equipos',
            'gas_lecturas',
            'gas_importaciones',
            'gas_detectores',
          ])
            expect([t, await contar(t, programaId)]).toEqual([t, 0]);
        });
      });
    });

    describe('CP-379 · aislamiento: un detector de otro programa no se ofrece ni se acepta', () => {
      it('la misma serie en otro programa no identifica, no aparece en el catálogo y su UUID se rechaza', async () => {
        await escenario(
          async ({ s, tx, programaId, otroPrograma, equipo, contar }) => {
            const otro = await otroPrograma();
            const ajeno = await equipo(otro, 'QA-ISO', 'Blackline');
            const ajenoCw = await equipo(otro, 'QA-ISO-CW', 'Crowcon');
            const [gasAjeno] = await tx
              .insert(schema.gasDetectores)
              .values({
                programaId: otro,
                serie: 'QA-ISO-GAS',
                marca: 'Blackline',
              })
              .returning();
            const log = await deviceLog([
              ['QA-ISO', '06:00:00', 1],
              ['QA-ISO-GAS', '06:00:00', 1],
            ]);
            const rev = await s.revisarDetectores([...log, crowcon()]);
            expect(rev.catalogo).toEqual([]);
            expect(rev.pendientes.map((p) => p.clave).sort()).toEqual(
              ['archivo:3', 'blackline:QA-ISO', 'blackline:QA-ISO-GAS'].sort(),
            );
            for (const id of [ajeno, ajenoCw, gasAjeno.id])
              await expect(
                s.importarLote([crowcon()], null, false, [
                  { clave: 'archivo:0', equipoId: id },
                ]),
              ).rejects.toThrow(/este espacio/);
            // El alta en A crea su propio equipo y no toca el de B.
            await s.importarLote(log, null, false, [
              { clave: 'blackline:QA-ISO', registrar: true },
              { clave: 'blackline:QA-ISO-GAS', registrar: true },
            ]);
            expect(await contar('equipos', programaId)).toBe(2);
            expect(await contar('equipos', otro)).toBe(2);
            expect(await contar('gas_lecturas', otro)).toBe(0);
          },
        );
      });
    });

    describe('CP-382 · bordes de la serie: mayúsculas, espacios, longitud y caracteres de control', () => {
      it('trim y mayúsculas se unifican; serie > 60 o con control se rechaza sin escribir', async () => {
        await escenario(async ({ s, programaId, equipo, contar }) => {
          await equipo(programaId, 'QA-B 82', 'Blackline');
          const igual = await deviceLog([['  qa-b 82\t', '06:00:00', 1]]);
          expect((await s.revisarDetectores(igual)).pendientes).toEqual([]);
          for (const mala of ['X'.repeat(61), 'QA\u0007B'])
            await expect(
              s.importarLote([crowcon()], null, false, [
                { clave: 'archivo:0', registrar: true, numeroSerie: mala },
              ]),
            ).rejects.toThrow(/entre 1 y 60 caracteres/);
          expect(await contar('equipos', programaId)).toBe(1);
        });
      });
      it('variantes con espacios internos o guion distinto se tratan como otra serie (comportamiento registrado)', async () => {
        await escenario(async ({ s, programaId, equipo }) => {
          await equipo(programaId, 'QA-B82', 'Blackline');
          const variantes = ['QA B82', 'QA-B 82', 'QAB82'];
          const pendientes: Record<string, number> = {};
          for (const v of variantes)
            pendientes[v] = (
              await s.revisarDetectores(await deviceLog([[v, '06:00:00', 1]]))
            ).pendientes.length;
          console.log(
            'CP-382 variantes de QA-B82 → pendientes:',
            JSON.stringify(pendientes),
          );
          expect(Object.values(pendientes)).toEqual([1, 1, 1]);
        });
      });
      // DEF-50 (DEF-48 en la ronda 1; ese número ya era de SS-18): en verde mientras el defecto siga (marco §6). Al corregirse pasa a rojo y se quita `.failing`.
      it.failing(
        'DEF-50 · una serie Crowcon que solo difiere en espacios o guiones no crea otro detector',
        async () => {
          await escenario(
            async ({ s, programaId, equipo, contar, lecturas }) => {
              await equipo(programaId, 'QA-B82', 'Crowcon');
              for (const variante of ['QA B82', 'QAB82'])
                await s
                  .importarLote([crowcon(`${variante}.csv`)], null, false, [
                    {
                      clave: 'archivo:0',
                      registrar: true,
                      numeroSerie: variante,
                    },
                  ])
                  .catch(() => undefined);
              const series = (await lecturas(programaId)).map((f) => f.equipo);
              console.log(
                'DEF-50 equipos tras registrar «QA B82» y «QAB82»:',
                await contar('equipos', programaId),
                '· series de las lecturas:',
                JSON.stringify([...new Set(series)]),
              );
              expect(await contar('equipos', programaId)).toBe(1);
              expect(new Set(series)).toEqual(new Set(['QA-B82']));
            },
          );
        },
      );
    });
  },
);
