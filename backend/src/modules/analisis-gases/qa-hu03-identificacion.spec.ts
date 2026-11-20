/**
 * SIG-819 · QA de HU-03: identificar el detector al importar.
 *
 *   CA-01. Crowcon no trae identificador: se elige del catálogo o se registra la serie.
 *   CA-02. Blackline sí lo trae: se toma del archivo sin pedir datos.
 *   CA-03. Si no existe en el catálogo, se ofrece registrarlo al confirmar.
 *
 * Corre contra las tablas reales de PostgreSQL, dentro de una transacción que
 * SIEMPRE se deshace. Pantalla y HTTP real: `backend/qa/sigma/playwright_hu03/`.
 *
 * Los títulos usan `CP-HU03-nn` y no `CP-nnn`: `qa-trazabilidad` lee el libro de
 * `minsur/`, donde esos números son otros casos. CP-HU03-01 = CP-066 del libro
 * de `sigma/`, y así en orden hasta CP-HU03-12 = CP-077.
 *
 * Sin DATABASE_URL local las pruebas quedan omitidas, no aprobadas.
 */
import { randomUUID } from 'node:crypto';
import { config } from 'dotenv';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as ExcelJS from 'exceljs';
import postgres from 'postgres';
import * as schema from '../../db/schema';
import { programaContextoStorage } from '../../common/programa-contexto';
import { AnalisisDatosService } from './analisis-datos.service';
import {
  DetectoresImportacion,
  leerEleccionesDetectores,
  serieDetector,
} from './importacion/detectores-importacion';

config({ quiet: true });
const url = process.env.DATABASE_URL;
const local =
  url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
const describeSql = local ? describe : describe.skip;
class Deshacer extends Error {
  constructor(readonly salida: unknown) {
    super('rollback de QA HU-03');
  }
}

const csv = (nombreArchivo = 'turno.csv', inicio = 6) => ({
  nombreArchivo,
  buffer: Buffer.from(
    `Time,SO2 (ppm)\n23/10/2026 0${inicio}:00:00,1\n23/10/2026 0${inicio}:01:00,2\n23/10/2026 0${inicio}:02:00,3`,
  ),
});

async function blackline(serie: string, serie2?: string) {
  const fila = (s: string) => ['2026-10-23 06:00:00', s, 'SO2', 1, 'ppm'];
  const salida: Array<{ buffer: Buffer; nombreArchivo: string }> = [];
  for (const [nombreArchivo, encabezado] of [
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
  ] as const) {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Export');
    ws.addRow([...encabezado]);
    ws.addRow(fila(serie));
    if (serie2) ws.addRow(fila(serie2));
    salida.push({
      nombreArchivo,
      buffer: Buffer.from(await wb.xlsx.writeBuffer()),
    });
  }
  return salida;
}

describeSql('QA · HU-03 identificación del detector (rollback)', () => {
  let cx: ReturnType<typeof postgres>;
  let db: ReturnType<typeof drizzle<typeof schema>>;
  beforeAll(() => {
    cx = postgres(url!, { max: 1, connect_timeout: 5, onnotice: () => {} });
    db = drizzle(cx, { schema });
  });
  afterAll(async () => {
    await cx?.end();
  });
  jest.setTimeout(60000);
  type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
  interface E {
    s: AnalisisDatosService;
    tx: Tx;
    programaId: string;
    otro: string;
    equipo: (
      serie: string,
      marca: string | null,
      opciones?: { activo?: boolean; tipo?: string; programa?: string },
    ) => Promise<string>;
    lecturas: () => Promise<Array<{ equipo: string }>>;
    catalogo: () => Promise<
      Array<{ id: string; numeroSerie: string; marca: string | null }>
    >;
  }
  const programa = async (tx: Tx) =>
    (
      await tx
        .insert(schema.programas)
        .values({
          codigo: `QA-HU03-${randomUUID().slice(0, 8)}`,
          nombre: 'HU03 QA',
          esDemo: true,
        })
        .returning()
    )[0];
  async function escenario<T>(fn: (e: E) => Promise<T>): Promise<T> {
    try {
      await db.transaction(async (tx) => {
        const p = await programa(tx);
        const q = await programa(tx);
        const tipos = new Map<string, string>();
        const equipo: E['equipo'] = async (
          serie,
          marca,
          {
            activo = true,
            tipo = 'Detector de gases',
            programa: prog = p.id,
          } = {},
        ) => {
          const clave = `${prog}|${tipo}`;
          if (!tipos.has(clave)) {
            const [t] = (await tx.execute(
              sql`INSERT INTO tipos_equipo (nombre, programa_id) VALUES (${tipo}, ${prog}) RETURNING id`,
            )) as unknown as Array<{ id: string }>;
            tipos.set(clave, t.id);
          }
          const [n] =
            (await tx.execute(sql`INSERT INTO equipos (tipo_equipo_id, programa_id, numero_serie, marca, activo)
            VALUES (${tipos.get(clave)!}, ${prog}, ${serie}, ${marca}, ${activo}) RETURNING id`)) as unknown as Array<{
              id: string;
            }>;
          return n.id;
        };
        await programaContextoStorage.run(
          { id: p.id, codigo: p.codigo, esDemo: true, plantillaCodigo: null },
          async () => {
            throw new Deshacer(
              await fn({
                s: new AnalisisDatosService(tx),
                tx,
                programaId: p.id,
                otro: q.id,
                equipo,
                lecturas: () =>
                  tx
                    .select({ equipo: schema.gasLecturas.equipo })
                    .from(schema.gasLecturas)
                    .where(sql`programa_id = ${p.id}`),
                catalogo: () => new DetectoresImportacion(tx).catalogo(),
              }),
            );
          },
        );
      });
    } catch (e) {
      if (e instanceof Deshacer) return e.salida as T;
      throw e;
    }
    throw new Error('La prueba debe deshacer la transacción.');
  }
  const codigo = (e: unknown) =>
    (e as { getResponse?: () => { code?: string } }).getResponse?.().code;
  const fallo = async (p: Promise<unknown>) =>
    p.then(
      () => {
        throw new Error('Debía rechazarse');
      },
      (e: unknown) => e,
    );

  describe('CP-HU03-01 · CA-01: Crowcon sin identificador', () => {
    it('la revisión lo deja pendiente por archivo y sin serie', () =>
      escenario(async ({ s, equipo }) => {
        await equipo('CW-1', 'Crowcon');
        const r = await s.revisarDetectores([
          csv('lunes.csv'),
          csv('martes.csv'),
        ]);
        expect(r.pendientes).toEqual([
          {
            clave: 'archivo:0',
            origen: 'crowcon',
            numeroSerie: null,
            archivos: ['lunes.csv'],
          },
          {
            clave: 'archivo:1',
            origen: 'crowcon',
            numeroSerie: null,
            archivos: ['martes.csv'],
          },
        ]);
        expect(r.catalogo.map((c) => c.numeroSerie)).toEqual(['CW-1']);
      }));
    it('sin elección responde DETECTOR_REQUERIDO y no guarda nada, por lote y por archivo suelto', () =>
      escenario(async ({ s, lecturas, catalogo }) => {
        expect(codigo(await fallo(s.importarLote([csv()], null)))).toBe(
          'DETECTOR_REQUERIDO',
        );
        expect(
          codigo(await fallo(s.importar(csv().buffer, 'turno.csv', null))),
        ).toBe('DETECTOR_REQUERIDO');
        expect(await lecturas()).toHaveLength(0);
        expect(await catalogo()).toHaveLength(0);
      }));
  });

  describe('CP-HU03-02 · CA-01: Crowcon elegido del catálogo', () => {
    it('las lecturas quedan con la serie del catálogo y no se crea equipo', () =>
      escenario(async ({ s, equipo, lecturas, catalogo }) => {
        const id = await equipo('CW-1', 'Crowcon');
        const r = await s.importarLote(
          [csv('nombre-cualquiera.csv')],
          null,
          false,
          [{ clave: 'archivo:0', equipoId: id }],
        );
        expect(r.archivos[0].error).toBeNull();
        expect(new Set((await lecturas()).map((l) => l.equipo))).toEqual(
          new Set(['CW-1']),
        );
        expect(await catalogo()).toHaveLength(1);
      }));
    it('la serie escrita a mano que ya existe usa el equipo del catálogo, aunque no se confirme alta', () =>
      escenario(async ({ s, equipo, lecturas, catalogo }) => {
        await equipo('CW-1', 'Crowcon');
        await s.importarLote([csv()], null, false, [
          { clave: 'archivo:0', numeroSerie: ' cw-1 ' },
        ]);
        expect(new Set((await lecturas()).map((l) => l.equipo))).toEqual(
          new Set(['CW-1']),
        );
        expect(await catalogo()).toHaveLength(1);
      }));
  });

  describe('CP-HU03-03 · CA-01 y CA-03: Crowcon con serie nueva', () => {
    it('sin confirmar el alta responde DETECTOR_NO_REGISTRADO', () =>
      escenario(async ({ s, lecturas, catalogo }) => {
        expect(
          codigo(
            await fallo(
              s.importarLote([csv()], null, false, [
                { clave: 'archivo:0', numeroSerie: 'CW-NEW' },
              ]),
            ),
          ),
        ).toBe('DETECTOR_NO_REGISTRADO');
        expect(await lecturas()).toHaveLength(0);
        expect(await catalogo()).toHaveLength(0);
      }));
    it('confirmando, registra el equipo Crowcon, lo audita y asocia las lecturas', () =>
      escenario(async ({ s, tx, lecturas, catalogo }) => {
        await s.importarLote([csv()], null, false, [
          { clave: 'archivo:0', numeroSerie: 'CW-NEW', registrar: true },
        ]);
        const [nuevo] = await catalogo();
        expect(nuevo).toMatchObject({
          numeroSerie: 'CW-NEW',
          marca: 'Crowcon',
        });
        expect(new Set((await lecturas()).map((l) => l.equipo))).toEqual(
          new Set(['CW-NEW']),
        );
        const [a] = (await tx.execute(
          sql`SELECT count(*)::int n FROM auditoria_acciones WHERE registro_id = ${nuevo.id} AND accion = 'equipo.crear_importacion'`,
        )) as unknown as Array<{ n: number }>;
        expect(a.n).toBe(1);
      }));
  });

  describe('CP-HU03-04 · CA-02: Blackline conocido', () => {
    it('toma el Device ID del archivo sin elecciones ni pendientes', () =>
      escenario(async ({ s, equipo, lecturas }) => {
        await equipo('BL-1', 'Blackline');
        const lote = await blackline('BL-1');
        expect((await s.revisarDetectores(lote)).pendientes).toEqual([]);
        const r = await s.importarLote(lote, null);
        expect(r.archivos.map((a) => a.error)).toEqual([null, null, null]);
        expect(new Set((await lecturas()).map((l) => l.equipo))).toEqual(
          new Set(['BL-1']),
        );
      }));
    it('un Device ID con otra capitalización se reúne bajo la serie del catálogo', () =>
      escenario(async ({ s, equipo, lecturas }) => {
        await equipo('BL-ABC', 'Blackline');
        const lote = await blackline('bl-abc');
        expect((await s.revisarDetectores(lote)).pendientes).toEqual([]);
        await s.importarLote(lote, null);
        expect(new Set((await lecturas()).map((l) => l.equipo))).toEqual(
          new Set(['BL-ABC']),
        );
      }));
  });

  describe('CP-HU03-05 · CA-03: Blackline desconocido', () => {
    it('se ofrece una vez para los tres exports; sin confirmar no guarda', () =>
      escenario(async ({ s, lecturas, catalogo }) => {
        const lote = await blackline('BL-NEW');
        const r = await s.revisarDetectores(lote);
        expect(r.pendientes).toHaveLength(1);
        expect(r.pendientes[0]).toMatchObject({
          clave: 'blackline:BL-NEW',
          origen: 'blackline',
          numeroSerie: 'BL-NEW',
        });
        expect(codigo(await fallo(s.importarLote(lote, null)))).toBe(
          'DETECTOR_NO_REGISTRADO',
        );
        expect(await lecturas()).toHaveLength(0);
        expect(await catalogo()).toHaveLength(0);
      }));
    it('confirmando se registra una sola vez y la siguiente importación no pide nada', () =>
      escenario(async ({ s, catalogo }) => {
        const lote = await blackline('BL-NEW');
        const r = await s.importarLote(lote, null, false, [
          { clave: 'blackline:BL-NEW', registrar: true },
        ]);
        expect(r.archivos.map((a) => a.error)).toEqual([null, null, null]);
        expect(await catalogo()).toMatchObject([
          { numeroSerie: 'BL-NEW', marca: 'Blackline' },
        ]);
        expect((await s.revisarDetectores(lote)).pendientes).toEqual([]);
      }));
    it('un export con dos detectores pide solo el desconocido y conserva los dos', () =>
      escenario(async ({ s, equipo, lecturas }) => {
        await equipo('BL-1', 'Blackline');
        const lote = await blackline('BL-1', 'BL-2');
        expect(
          (await s.revisarDetectores(lote)).pendientes.map(
            (p) => p.numeroSerie,
          ),
        ).toEqual(['BL-2']);
        await s.importarLote(lote, null, false, [
          { clave: 'blackline:BL-2', registrar: true },
        ]);
        expect(new Set((await lecturas()).map((l) => l.equipo))).toEqual(
          new Set(['BL-1', 'BL-2']),
        );
      }));
  });

  describe('CP-HU03-06 · identificación ambigua: la serie existe pero no sirve', () => {
    it.each([
      ['inactivo', 'BL-X', 'Blackline', { activo: false }],
      ['de otra marca', 'BL-X', 'Crowcon', {}],
    ])(
      'Blackline con equipo %s: queda pendiente y se rechaza sin alta',
      (_n, serie, marca, op) =>
        escenario(async ({ s, equipo, lecturas, catalogo }) => {
          await equipo(serie, marca, op);
          const lote = await blackline(serie);
          expect((await s.revisarDetectores(lote)).pendientes).toHaveLength(1);
          await expect(
            s.importarLote(lote, null, false, [
              { clave: `blackline:${serie}`, registrar: true },
            ]),
          ).rejects.toThrow(/inactivo o pertenece a otra marca/);
          expect(await lecturas()).toHaveLength(0);
          expect((await catalogo()).length).toBeLessThanOrEqual(1);
        }),
    );
    it('la serie de otro tipo de instrumento no se convierte en detector', () =>
      escenario(async ({ s, equipo, lecturas, catalogo }) => {
        await equipo('BOMBA-1', 'Gilian', { tipo: 'Bomba de muestreo' });
        const lote = await blackline('BOMBA-1');
        const r = await s
          .importarLote(lote, null, false, [
            { clave: 'blackline:BOMBA-1', registrar: true },
          ])
          .catch((e: Error) => e);
        const errores =
          r instanceof Error ? [r.message] : r.archivos.map((a) => a.error);
        expect(errores.join(' ')).toMatch(
          /no está disponible|ya pertenece a otro equipo/,
        );
        expect(await lecturas()).toHaveLength(0);
        expect(await catalogo()).toHaveLength(0);
      }));
    it('Crowcon inactivo o de otra marca se rechaza aunque se envíe su UUID', () =>
      escenario(async ({ s, equipo, lecturas }) => {
        const inactivo = await equipo('CW-OFF', 'Crowcon', { activo: false });
        const marca = await equipo('BL-9', 'Blackline');
        for (const id of [inactivo, marca])
          await expect(
            s.importarLote([csv()], null, false, [
              { clave: 'archivo:0', equipoId: id },
            ]),
          ).rejects.toThrow(/inactivo o pertenece a otra marca/);
        expect(await lecturas()).toHaveLength(0);
      }));
    it('dos archivos no pueden dar de alta la misma serie con dos marcas', () =>
      escenario(async ({ s, catalogo }) => {
        const lote = [...(await blackline('MIX-1')), csv()];
        await expect(
          s.importarLote(lote, null, false, [
            { clave: 'blackline:MIX-1', registrar: true },
            { clave: 'archivo:3', numeroSerie: 'mix-1', registrar: true },
          ]),
        ).rejects.toThrow(/dos marcas/);
        expect(await catalogo()).toHaveLength(0);
      }));
  });

  describe('CP-HU03-07 · validación de la elección', () => {
    it.each([
      ['vacía', '   '],
      ['de 61 caracteres', 'X'.repeat(61)],
      ['con control', 'CW\u0007'],
    ])('rechaza la serie %s', (_n, serie) => {
      expect(() => serieDetector(serie)).toThrow(/entre 1 y 60/);
    });
    it.each([
      ['JSON roto', '{no'],
      ['un objeto', '{"a":1}'],
      ['sin clave', '[{"registrar":true}]'],
      ['UUID mal formado', '[{"clave":"archivo:0","equipoId":"1"}]'],
      ['campo ajeno', '[{"clave":"a","programaId":"x"}]'],
      ['serie vacía', '[{"clave":"a","numeroSerie":" "}]'],
    ])('el contrato rechaza %s', (_n, valor) => {
      expect(() => leerEleccionesDetectores(valor)).toThrow();
    });
    it('rechaza clave ajena, clave repetida, elegir y registrar a la vez, y reemplazar el Device ID', () =>
      escenario(async ({ s, equipo }) => {
        const id = await equipo('CW-1', 'Crowcon');
        await expect(
          s.importarLote([csv()], null, false, [
            { clave: 'archivo:9', equipoId: id },
          ]),
        ).rejects.toThrow(/no corresponde/);
        await expect(
          s.importarLote([csv()], null, false, [
            { clave: 'archivo:0', equipoId: id },
            { clave: 'archivo:0', equipoId: id },
          ]),
        ).rejects.toThrow(/no corresponde/);
        await expect(
          s.importarLote([csv()], null, false, [
            { clave: 'archivo:0', equipoId: id, registrar: true },
          ]),
        ).rejects.toThrow(/Selecciona un detector o registra/);
        await expect(
          s.importarLote(await blackline('BL-1'), null, false, [
            { clave: 'blackline:BL-1', numeroSerie: 'OTRA', registrar: true },
          ]),
        ).rejects.toThrow(/no se puede reemplazar/);
      }));
  });

  describe('CP-HU03-08 · agrupar por equipo', () => {
    it('dos CSV de nombres distintos se agrupan y reimportar no duplica', () =>
      escenario(async ({ s, equipo, lecturas }) => {
        const id = await equipo('CW-1', 'Crowcon');
        await s.importarLote([csv('lunes.csv', 6)], null, false, [
          { clave: 'archivo:0', equipoId: id },
        ]);
        await s.importarLote([csv('martes.csv', 7)], null, false, [
          { clave: 'archivo:0', equipoId: id },
        ]);
        expect(await lecturas()).toHaveLength(6);
        await s.importarLote([csv('otra-vez-lunes.csv', 6)], null, false, [
          { clave: 'archivo:0', equipoId: id },
        ]);
        expect(await lecturas()).toHaveLength(6);
        expect(new Set((await lecturas()).map((l) => l.equipo))).toEqual(
          new Set(['CW-1']),
        );
      }));
    // Fija OBS-31: el sistema no puede saber que es el mismo archivo con otro detector.
    it('el mismo CSV asignado a dos detectores queda duplicado, uno por serie', () =>
      escenario(async ({ s, equipo, lecturas }) => {
        const uno = await equipo('CW-1', 'Crowcon');
        const dos = await equipo('CW-2', 'Crowcon');
        await s.importarLote([csv('turno.csv')], null, false, [
          { clave: 'archivo:0', equipoId: uno },
        ]);
        await s.importarLote([csv('turno.csv')], null, false, [
          { clave: 'archivo:0', equipoId: dos },
        ]);
        expect(await lecturas()).toHaveLength(6);
      }));
    it('no queda ninguna lectura con el nombre del archivo ni con la etiqueta temporal', () =>
      escenario(async ({ s, equipo, lecturas }) => {
        const id = await equipo('CW-1', 'Crowcon');
        await s.importarLote([csv('Crowcon jorge.csv')], null, false, [
          { clave: 'archivo:0', equipoId: id },
        ]);
        expect(
          (await lecturas()).some((l) =>
            /Crowcon|por identificar/i.test(l.equipo),
          ),
        ).toBe(false);
      }));
    it('lote mixto: Crowcon y Blackline se identifican cada uno por su vía', () =>
      escenario(async ({ s, equipo, lecturas }) => {
        const id = await equipo('CW-1', 'Crowcon');
        await equipo('BL-1', 'Blackline');
        await s.importarLote(
          [csv(), ...(await blackline('BL-1'))],
          null,
          false,
          [{ clave: 'archivo:0', equipoId: id }],
        );
        expect(new Set((await lecturas()).map((l) => l.equipo))).toEqual(
          new Set(['CW-1', 'BL-1']),
        );
      }));
  });

  describe('CP-HU03-09 · aislamiento entre espacios', () => {
    it('un UUID de otro espacio se rechaza sin tocar nada', () =>
      escenario(async ({ s, equipo, otro, lecturas }) => {
        const ajeno = await equipo('CW-AJENO', 'Crowcon', { programa: otro });
        await expect(
          s.importarLote([csv()], null, false, [
            { clave: 'archivo:0', equipoId: ajeno },
          ]),
        ).rejects.toThrow(/no está disponible/);
        expect(await lecturas()).toHaveLength(0);
      }));
    it('la misma serie puede registrarse en otro espacio y el catálogo no se cruza', () =>
      escenario(async ({ s, equipo, otro, catalogo }) => {
        await equipo('BL-COMPARTIDA', 'Blackline', { programa: otro });
        const lote = await blackline('BL-COMPARTIDA');
        expect((await s.revisarDetectores(lote)).pendientes).toHaveLength(1);
        await s.importarLote(lote, null, false, [
          { clave: 'blackline:BL-COMPARTIDA', registrar: true },
        ]);
        expect(await catalogo()).toHaveLength(1);
      }));
  });

  describe('CP-HU03-10 · atomicidad del alta', () => {
    it('revisar y previsualizar no crean equipos', () =>
      escenario(async ({ s, lecturas, catalogo }) => {
        await s.revisarDetectores([csv()]);
        await s.previsualizarLote(
          [csv()],
          [{ clave: 'archivo:0', numeroSerie: 'CW-NEW', registrar: true }],
        );
        expect(await catalogo()).toHaveLength(0);
        expect(await lecturas()).toHaveLength(0);
      }));
    it('un lote con un archivo sin resolver no guarda ninguno', () =>
      escenario(async ({ s, equipo, lecturas, catalogo }) => {
        const id = await equipo('CW-1', 'Crowcon');
        expect(
          codigo(
            await fallo(
              s.importarLote([csv('a.csv'), csv('b.csv', 7)], null, false, [
                { clave: 'archivo:0', equipoId: id },
              ]),
            ),
          ),
        ).toBe('DETECTOR_REQUERIDO');
        expect(await lecturas()).toHaveLength(0);
        expect(await catalogo()).toHaveLength(1);
      }));
  });

  describe('CP-HU03-11 · el alta por importación llega al catálogo de HU-22', () => {
    it('una serie Crowcon nueva aparece en el catálogo de detectores con datos por completar', () =>
      escenario(async ({ s }) => {
        await s.importarLote([csv()], null, false, [
          { clave: 'archivo:0', numeroSerie: 'CW-NEW', registrar: true },
        ]);
        expect(
          (await s.detectores()).find((d) => d.serie === 'CW-NEW'),
        ).toMatchObject({ pendienteCompletar: true });
      }));
    it('una serie Blackline nueva aparece en el catálogo de detectores con datos por completar', () =>
      escenario(async ({ s }) => {
        await s.importarLote(await blackline('BL-NEW'), null, false, [
          { clave: 'blackline:BL-NEW', registrar: true },
        ]);
        expect(
          (await s.detectores()).find((d) => d.serie === 'BL-NEW'),
        ).toMatchObject({ pendienteCompletar: true });
      }));
  });

  // DEF-13 abierto: la importación consulta `equipos`, no `gas_detectores`. Al corregirlo, estas pruebas saltan.
  describe('CP-HU03-12 · un detector del catálogo de HU-22 se reconoce al importar', () => {
    const delCatalogo = (
      tx: Tx,
      programaId: string,
      serie: string,
      marca: string,
    ) =>
      tx.execute(sql`
      INSERT INTO gas_detectores (programa_id, serie, marca, modelo) VALUES (${programaId}, ${serie}, ${marca}, 'G7c')`);
    it('la salida manual (escribir la serie y registrarla) no duplica el detector del catálogo', () =>
      escenario(async ({ s, tx, programaId }) => {
        await delCatalogo(tx, programaId, 'H22-CW', 'Crowcon');
        await s.importarLote([csv()], null, false, [
          { clave: 'archivo:0', numeroSerie: 'H22-CW', registrar: true },
        ]);
        expect(
          (await s.detectores()).filter((d) => d.serie === 'H22-CW'),
        ).toHaveLength(1);
      }));
    it.failing('Blackline registrado en gas_detectores no pide datos', () =>
      escenario(async ({ s, tx, programaId }) => {
        await delCatalogo(tx, programaId, 'H22-BL', 'Blackline');
        expect(
          (await s.revisarDetectores(await blackline('H22-BL'))).pendientes,
        ).toEqual([]);
      }),
    );
    it.failing(
      'Crowcon registrado en gas_detectores aparece para elegirlo',
      () =>
        escenario(async ({ s, tx, programaId }) => {
          await delCatalogo(tx, programaId, 'H22-CW', 'Crowcon');
          expect(
            (await s.revisarDetectores([csv()])).catalogo.map(
              (c) => c.numeroSerie,
            ),
          ).toContain('H22-CW');
        }),
    );
  });
});
