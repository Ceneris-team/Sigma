/**
 * SIG-816 · HU-22 «Registrar catálogo de detectores»: criterios de aceptación,
 * flujos y errores contra el esquema real (subtareas SIG-799 a SIG-802).
 *
 *   CA-01. Al guardar, el detector queda en mi programa con su estado.
 *   CA-02. Al importar eventos de bump o calibración se actualiza el último bump.
 *   CA-03. Con la calibración vencida, la serie entrega el aviso.
 *
 * `detectores.spec.ts` prueba sobre un esquema temporal armado a mano. Aquí
 * corre contra las tablas reales de PostgreSQL, dentro de una transacción que
 * SIEMPRE se deshace (programas de usar y tirar). Permisos, pantalla y los
 * flujos que pasan por el contexto HTTP van en Playwright:
 * `backend/qa/sigma/playwright_hu22/`.
 *
 * Los títulos usan `CP-HU22-nn` y no `CP-nnn`: `qa-trazabilidad` lee el libro
 * de `minsur/`, donde esos números ya son otros casos. Equivalencia con el
 * libro de `sigma/`: CP-HU22-01 = CP-047 … CP-HU22-08 = CP-054, y
 * CP-HU22-09 = CP-064.
 *
 * Sin DATABASE_URL las pruebas de base quedan omitidas, no aprobadas.
 */
import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import * as dotenv from 'dotenv';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as ExcelJS from 'exceljs';
import postgres from 'postgres';
import { AnalisisDatosService } from './analisis-datos.service';
import { ImportacionGasesService } from './importacion/importacion.service';
import {
  consultarDetectores,
  guardarDetector,
  hoyLima,
  type EntradaDetector,
} from './detectores';

dotenv.config({ quiet: true });

const hayBase = !!process.env.DATABASE_URL;
const describeBase = hayBase ? describe : describe.skip;
if (!hayBase) {
  console.warn('SIG-816: HU-22 omitida sin DATABASE_URL, no aprobada.');
}

let cx: ReturnType<typeof postgres>;
let db: ReturnType<typeof drizzle>;

beforeAll(() => {
  if (!hayBase) return;
  cx = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  db = drizzle(cx);
});
afterAll(async () => {
  if (cx) await cx.end();
});

class Deshacer<T> extends Error {
  constructor(readonly salida: T) {
    super('rollback de la prueba de QA');
  }
}
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Conexion = Parameters<typeof guardarDetector>[0];
const filasDe = <T>(r: unknown) => r as T[];

/** Día relativo a hoy en Lima, la misma referencia que usa el servicio. */
const dia = (delta: number) =>
  new Date(Date.parse(`${hoyLima()}T00:00:00Z`) + delta * 86_400_000)
    .toISOString()
    .slice(0, 10);
const valido = (cambios: Partial<EntradaDetector> = {}): EntradaDetector => ({
  serie: 'QA-DET-1',
  marca: 'Blackline',
  modelo: 'G7c',
  fechaCalibracion: dia(-100),
  fechaVencimiento: dia(200),
  ...cambios,
});

interface Entorno {
  tx: Tx;
  con: Conexion;
  svc: AnalisisDatosService;
  a: string;
  b: string;
  lista: (programa?: string) => ReturnType<typeof consultarDetectores>;
  importar: (filas: unknown[][]) => Promise<unknown>;
}

async function crearPrograma(tx: Tx) {
  const [p] = filasDe<{ id: string }>(
    await tx.execute(sql`
    INSERT INTO programas (nombre, codigo) VALUES ('QA HU-22', ${`QA-H22-${randomUUID().slice(0, 8)}`}) RETURNING id
  `),
  );
  await tx.execute(sql`
    INSERT INTO gas_umbrales (programa_id, gas, unidad, limite_inferior, limite_superior, evacuacion, stel, twa, fuente_norma)
    VALUES (${p.id}, 'H2S', 'ppm', NULL, 10, 15, 15, 10, 'SSOst0026 6.1.5.A')
  `);
  return p.id;
}

/** Excel con la cabecera real del Device Report (DATA <id>.xlsx), el que trae `Gas bump`. */
async function libroDeviceReport(filas: unknown[][]) {
  const wb = new ExcelJS.Workbook();
  const hoja = wb.addWorksheet('datos');
  hoja.addRow([
    'User_DateTime',
    'Event_Type',
    'Unit_ID',
    'Sensor_1_Gas',
    'Sensor_1_Reading',
    'Sensor_1_Unit',
  ]);
  for (const f of filas) hoja.addRow(f);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

async function enCatalogo<T>(fn: (e: Entorno) => Promise<T>): Promise<T> {
  try {
    await db.transaction(async (tx) => {
      const a = await crearPrograma(tx);
      const b = await crearPrograma(tx);
      const con = tx as unknown as Conexion;
      const svc = Object.assign(new AnalisisDatosService(tx as never), {
        programaId: () => Promise.resolve(a),
      });
      // HT-09: leer y guardar viven en el servicio de importación.
      const interno = new ImportacionGasesService(tx as never);
      throw new Deshacer(
        await fn({
          tx,
          con,
          svc,
          a,
          b,
          lista: (programa = a) => consultarDetectores(con, programa),
          importar: async (filas) =>
            interno.guardarArchivo(
              () => svc.programaId(),
              await interno.leerArchivo(
                await libroDeviceReport(filas),
                'DATA qa.xlsx',
              ),
              'DATA qa.xlsx',
              null,
            ),
        }),
      );
    });
  } catch (e) {
    if (e instanceof Deshacer) return e.salida as T;
    throw e;
  }
  throw new Error('la transacción hizo COMMIT: no debería llegar aquí');
}

/** Un 23505 aborta la transacción: el intento va en un savepoint propio. */
const intentar = (tx: Tx, fn: (c: Conexion) => Promise<unknown>) =>
  tx.transaction((sp) => fn(sp as unknown as Conexion));

describeBase('QA · HU-22 catálogo de detectores sobre el esquema real', () => {
  describe('CP-HU22-01 · CA-01: registrar deja el detector en mi programa con su estado', () => {
    it('guarda los campos y lo devuelve al consultar el catálogo', () =>
      enCatalogo(async (e) => {
        const d = await guardarDetector(
          e.con,
          e.a,
          valido({ ultimoBump: `${dia(-1)}T07:15:30` }),
        );
        expect(await e.lista()).toEqual([d]);
        expect(d).toMatchObject({
          serie: 'QA-DET-1',
          marca: 'Blackline',
          modelo: 'G7c',
          fechaCalibracion: dia(-100),
          fechaVencimiento: dia(200),
          ultimoBump: `${dia(-1)}T07:15:30`,
          estado: 'vigente',
          pendienteCompletar: false,
        });
      }));

    it.each([
      [31, 'vigente'],
      [30, 'por_vencer'],
      [1, 'por_vencer'],
      [0, 'por_vencer'],
      [-1, 'vencida'],
    ])('vence en %i días: %s', (dias, estado) =>
      enCatalogo(async (e) => {
        const d = await guardarDetector(
          e.con,
          e.a,
          valido({ fechaCalibracion: dia(-400), fechaVencimiento: dia(dias) }),
        );
        expect(d.estado).toBe(estado);
        expect((await e.lista())[0].estado).toBe(estado);
      }),
    );

    it('quita los espacios de los extremos y el bump vacío queda sin registro', () =>
      enCatalogo(async (e) => {
        const d = await guardarDetector(
          e.con,
          e.a,
          valido({
            serie: '  QA-ESP  ',
            marca: ' Blackline ',
            modelo: ' G7 ',
            ultimoBump: '',
          }),
        );
        expect(d).toMatchObject({
          serie: 'QA-ESP',
          marca: 'Blackline',
          modelo: 'G7',
          ultimoBump: null,
        });
      }));

    it('un texto con comillas se guarda literal, sin alterar la consulta', () =>
      enCatalogo(async (e) => {
        const serie = `QA'; DROP TABLE gas_detectores;--`;
        await guardarDetector(e.con, e.a, valido({ serie }));
        expect((await e.lista())[0].serie).toBe(serie);
      }));

    it.each([
      [
        'longitudes máximas',
        {
          serie: 'S'.repeat(60),
          marca: 'M'.repeat(100),
          modelo: 'O'.repeat(150),
        },
      ],
      [
        'vencimiento igual a la calibración',
        { fechaCalibracion: dia(-1), fechaVencimiento: dia(-1) },
      ],
      [
        'calibración y bump de hoy',
        { fechaCalibracion: dia(0), ultimoBump: `${dia(0)}T00:00:00` },
      ],
    ])('acepta el límite: %s', (_n, cambios) =>
      enCatalogo(async (e) => {
        await expect(
          guardarDetector(e.con, e.a, valido(cambios)),
        ).resolves.toBeDefined();
      }),
    );
  });

  describe('CP-HU22-02 · aislamiento entre programas', () => {
    it('el detector solo aparece en su programa', () =>
      enCatalogo(async (e) => {
        await guardarDetector(e.con, e.a, valido());
        expect(await e.lista(e.a)).toHaveLength(1);
        expect(await e.lista(e.b)).toHaveLength(0);
      }));

    it('la misma serie puede existir en otro programa', () =>
      enCatalogo(async (e) => {
        await guardarDetector(e.con, e.a, valido());
        await guardarDetector(e.con, e.b, valido({ marca: 'Otra' }));
        expect((await e.lista(e.a))[0].marca).toBe('Blackline');
        expect((await e.lista(e.b))[0].marca).toBe('Otra');
      }));

    it('editar con el id de otro programa responde 404 y no cambia nada', () =>
      enCatalogo(async (e) => {
        const d = await guardarDetector(e.con, e.b, valido());
        await expect(
          guardarDetector(e.con, e.a, valido({ marca: 'Intruso' }), d.id),
        ).rejects.toBeInstanceOf(NotFoundException);
        expect((await e.lista(e.b))[0].marca).toBe('Blackline');
      }));

    it('un id inexistente responde 404', () =>
      enCatalogo(async (e) => {
        await expect(
          guardarDetector(e.con, e.a, valido(), randomUUID()),
        ).rejects.toBeInstanceOf(NotFoundException);
      }));
  });

  describe('CP-HU22-03 · datos incompletos o inválidos', () => {
    it.each<[string, Partial<EntradaDetector>]>([
      ['serie vacía', { serie: '' }],
      ['serie solo con espacios', { serie: '   ' }],
      ['marca vacía', { marca: '' }],
      ['modelo solo con espacios', { modelo: '  ' }],
      ['serie de 61 caracteres', { serie: 'S'.repeat(61) }],
      ['marca de 101 caracteres', { marca: 'M'.repeat(101) }],
      ['modelo de 151 caracteres', { modelo: 'O'.repeat(151) }],
      ['sin fecha de calibración', { fechaCalibracion: '' }],
      ['sin fecha de vencimiento', { fechaVencimiento: '' }],
      ['fecha en otro formato', { fechaCalibracion: '01/10/2026' }],
      ['fecha imposible', { fechaVencimiento: '2027-02-30' }],
      [
        'vencimiento anterior a la calibración',
        { fechaCalibracion: dia(-10), fechaVencimiento: dia(-11) },
      ],
      [
        'calibración futura',
        { fechaCalibracion: dia(1), fechaVencimiento: dia(200) },
      ],
      ['bump futuro', { ultimoBump: `${dia(1)}T08:00:00` }],
      ['bump sin hora', { ultimoBump: dia(-1) }],
      ['bump con hora imposible', { ultimoBump: `${dia(-1)}T25:00:00` }],
    ])('rechaza %s con 400 y no guarda', (_n, cambios) =>
      enCatalogo(async (e) => {
        await expect(
          guardarDetector(e.con, e.a, valido(cambios)),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(await e.lista()).toHaveLength(0);
      }),
    );
  });

  describe('CP-HU22-04 · identificación única por serie', () => {
    it.each([
      ['igual', 'QA-DUP'],
      ['en minúsculas', 'qa-dup'],
      ['con espacios', '  QA-DUP '],
      ['mezclada', 'Qa-DuP'],
    ])('rechaza con 409 la serie repetida %s', (_n, serie) =>
      enCatalogo(async (e) => {
        await guardarDetector(e.con, e.a, valido({ serie: 'QA-DUP' }));
        await expect(
          intentar(e.tx, (c) =>
            guardarDetector(c, e.a, valido({ serie, marca: 'Otra' })),
          ),
        ).rejects.toBeInstanceOf(ConflictException);
        const filas = await e.lista();
        expect(filas).toHaveLength(1);
        expect(filas[0].marca).toBe('Blackline');
      }),
    );

    it('el índice único también protege una escritura directa en la tabla', () =>
      enCatalogo(async (e) => {
        await guardarDetector(e.con, e.a, valido({ serie: 'QA-DUP' }));
        await expect(
          e.tx.transaction((sp) =>
            sp.execute(
              sql`INSERT INTO gas_detectores (programa_id, serie) VALUES (${e.a}, ' qa-dup ')`,
            ),
          ),
        ).rejects.toBeDefined();
      }));
  });

  describe('CP-HU22-05 · editar y completar', () => {
    it('la serie no puede cambiarse al editar', () =>
      enCatalogo(async (e) => {
        const d = await guardarDetector(e.con, e.a, valido());
        await expect(
          guardarDetector(e.con, e.a, valido({ serie: 'OTRA' }), d.id),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect((await e.lista())[0].serie).toBe('QA-DET-1');
      }));

    it('renovar el certificado cambia el estado de vencido a vigente', () =>
      enCatalogo(async (e) => {
        const d = await guardarDetector(
          e.con,
          e.a,
          valido({ fechaVencimiento: dia(-1) }),
        );
        expect(d.estado).toBe('vencida');
        const r = await guardarDetector(
          e.con,
          e.a,
          valido({ fechaCalibracion: dia(0), fechaVencimiento: dia(365) }),
          d.id,
        );
        expect(r.estado).toBe('vigente');
        expect(await e.lista()).toHaveLength(1);
      }));

    it('un detector creado por importación queda por completar y se completa sin perder el evento', () =>
      enCatalogo(async (e) => {
        await e.importar([
          [`${dia(-3)} 07:00:00`, 'Calibration', 'QA-IMP', 'H2S', 0, 'ppm'],
        ]);
        const [d] = await e.lista();
        expect(d).toMatchObject({
          serie: 'QA-IMP',
          marca: null,
          modelo: null,
          estado: 'sin_certificado',
          pendienteCompletar: true,
        });
        const r = await guardarDetector(
          e.con,
          e.a,
          valido({ serie: 'QA-IMP' }),
          d.id,
        );
        expect(r).toMatchObject({
          pendienteCompletar: false,
          estado: 'vigente',
          ultimoBump: `${dia(-3)}T07:00:00`,
          ultimaCalibracionEvento: `${dia(-3)}T07:00:00`,
        });
      }));

    // Queda en OBS: editar a una fecha anterior responde bien, pero no la aplica.
    it('el último bump no retrocede al editar, aunque el guardado responda bien', () =>
      enCatalogo(async (e) => {
        const d = await guardarDetector(
          e.con,
          e.a,
          valido({ ultimoBump: `${dia(-1)}T08:00:00` }),
        );
        const r = await guardarDetector(
          e.con,
          e.a,
          valido({ ultimoBump: `${dia(-5)}T08:00:00` }),
          d.id,
        );
        expect(r.ultimoBump).toBe(`${dia(-1)}T08:00:00`);
      }));
  });

  describe('CP-HU22-06 · CA-02: el evento importado actualiza el último bump', () => {
    it.each([
      'Gas bump',
      'GAS BUMP',
      'Bump test',
      'bump',
      'Cal check',
      'Calibration',
      'Calibración',
      'Gas calibration',
    ])('el evento %s con la cabecera real del Device Report', (evento) =>
      enCatalogo(async (e) => {
        await guardarDetector(e.con, e.a, valido());
        await e.importar([
          [`${dia(-2)} 06:30:15`, evento, 'QA-DET-1', 'H2S', 0, 'ppm'],
        ]);
        expect((await e.lista())[0].ultimoBump).toBe(`${dia(-2)}T06:30:15`);
      }),
    );

    it('asocia la serie sin distinguir mayúsculas ni duplica el detector', () =>
      enCatalogo(async (e) => {
        await guardarDetector(e.con, e.a, valido());
        await e.importar([
          [`${dia(-2)} 06:30:15`, 'Gas bump', 'qa-det-1', 'H2S', 0, 'ppm'],
        ]);
        const filas = await e.lista();
        expect(filas).toHaveLength(1);
        expect(filas[0].ultimoBump).toBe(`${dia(-2)}T06:30:15`);
      }));

    it('toma el evento más reciente y separa los detectores de un mismo archivo', () =>
      enCatalogo(async (e) => {
        await e.importar([
          [`${dia(-5)} 06:00:00`, 'Gas bump', 'QA-A', 'H2S', 0, 'ppm'],
          [`${dia(-2)} 06:00:00`, 'Gas bump', 'QA-A', 'O2', 20.9, '%'],
          [`${dia(-4)} 06:00:00`, 'Gas bump', 'QA-B', 'H2S', 0, 'ppm'],
        ]);
        expect((await e.lista()).map((d) => [d.serie, d.ultimoBump])).toEqual([
          ['QA-A', `${dia(-2)}T06:00:00`],
          ['QA-B', `${dia(-4)}T06:00:00`],
        ]);
      }));

    it('reimportar un archivo antiguo no retrocede la fecha', () =>
      enCatalogo(async (e) => {
        await e.importar([
          [`${dia(-2)} 06:00:00`, 'Gas bump', 'QA-A', 'H2S', 0, 'ppm'],
        ]);
        await e.importar([
          [`${dia(-9)} 06:00:00`, 'Gas bump', 'QA-A', 'H2S', 0, 'ppm'],
        ]);
        expect((await e.lista())[0].ultimoBump).toBe(`${dia(-2)}T06:00:00`);
      }));

    it('un bump manual más reciente que el archivo se conserva', () =>
      enCatalogo(async (e) => {
        await guardarDetector(
          e.con,
          e.a,
          valido({ ultimoBump: `${dia(-1)}T08:00:00` }),
        );
        await e.importar([
          [`${dia(-9)} 06:00:00`, 'Gas bump', 'QA-DET-1', 'H2S', 0, 'ppm'],
        ]);
        expect((await e.lista())[0].ultimoBump).toBe(`${dia(-1)}T08:00:00`);
      }));
  });

  describe('CP-HU22-07 · eventos que NO son un bump realizado', () => {
    it.each([
      'Bump test failed',
      'Gas bump failed',
      'High threshold',
      'Low threshold ended',
      'Location',
      'Power on',
    ])('el evento %s no actualiza el último bump', (evento) =>
      enCatalogo(async (e) => {
        await guardarDetector(e.con, e.a, valido());
        await e.importar([
          [`${dia(-2)} 06:30:15`, evento, 'QA-DET-1', 'H2S', 1, 'ppm'],
        ]);
        expect((await e.lista())[0].ultimoBump).toBeNull();
      }),
    );
  });

  describe('CP-HU22-08 · la importación no toca los datos del certificado', () => {
    it('un archivo no reemplaza marca, modelo ni las fechas manuales', () =>
      enCatalogo(async (e) => {
        await guardarDetector(e.con, e.a, valido());
        await e.importar([
          [`${dia(-2)} 06:30:15`, 'Calibration', 'QA-DET-1', 'H2S', 0, 'ppm'],
        ]);
        expect((await e.lista())[0]).toMatchObject({
          marca: 'Blackline',
          modelo: 'G7c',
          fechaCalibracion: dia(-100),
          fechaVencimiento: dia(200),
          ultimaCalibracionEvento: `${dia(-2)}T06:30:15`,
        });
      }));

    // Queda en OBS para el PO: una calibración importada no renueva la vigencia.
    it('un detector vencido sigue vencido tras importar una calibración posterior', () =>
      enCatalogo(async (e) => {
        await guardarDetector(
          e.con,
          e.a,
          valido({ fechaCalibracion: dia(-400), fechaVencimiento: dia(-30) }),
        );
        await e.importar([
          [`${dia(-2)} 06:30:15`, 'Calibration', 'QA-DET-1', 'H2S', 0, 'ppm'],
        ]);
        expect((await e.lista())[0]).toMatchObject({
          estado: 'vencida',
          ultimaCalibracionEvento: `${dia(-2)}T06:30:15`,
        });
      }));
  });

  describe('CP-HU22-09 · CA-03: la serie entrega el estado del detector', () => {
    const conSerie = (e: Entorno, serie: string, fecha = dia(-2)) =>
      e.importar([
        [`${fecha} 08:00:00`, 'Location', serie, 'H2S', 1, 'ppm'],
        [`${fecha} 08:05:00`, 'Location', serie, 'H2S', 1, 'ppm'],
      ]);
    const verSerie = (e: Entorno, equipo: string, fecha = dia(-2)) =>
      e.svc.serie({ equipo, gas: 'H2S', desde: fecha, hasta: fecha });

    it('vencida: trae estado y fecha de vencimiento para el aviso', () =>
      enCatalogo(async (e) => {
        await guardarDetector(
          e.con,
          e.a,
          valido({ fechaCalibracion: dia(-400), fechaVencimiento: dia(-30) }),
        );
        await conSerie(e, 'QA-DET-1');
        const r = await verSerie(e, 'QA-DET-1');
        expect(r.detector).toMatchObject({
          serie: 'QA-DET-1',
          estado: 'vencida',
          fechaVencimiento: dia(-30),
        });
      }));

    it.each([
      [200, 'vigente'],
      [10, 'por_vencer'],
    ])('vence en %i días: estado %s, que no es vencida', (dias, estado) =>
      enCatalogo(async (e) => {
        await guardarDetector(
          e.con,
          e.a,
          valido({ fechaVencimiento: dia(dias) }),
        );
        await conSerie(e, 'QA-DET-1');
        expect((await verSerie(e, 'QA-DET-1')).detector?.estado).toBe(estado);
      }),
    );

    it('importada sin certificado: sin_certificado, no se presume apta', () =>
      enCatalogo(async (e) => {
        await conSerie(e, 'QA-NUEVO');
        expect((await verSerie(e, 'QA-NUEVO')).detector).toMatchObject({
          estado: 'sin_certificado',
          pendienteCompletar: true,
        });
      }));

    it('el aviso no se cruza con el detector de otro programa', () =>
      enCatalogo(async (e) => {
        await guardarDetector(
          e.con,
          e.b,
          valido({ fechaCalibracion: dia(-400), fechaVencimiento: dia(-30) }),
        );
        await guardarDetector(e.con, e.a, valido());
        await conSerie(e, 'QA-DET-1');
        expect((await verSerie(e, 'QA-DET-1')).detector?.estado).toBe(
          'vigente',
        );
      }));

    // Queda en OBS para el PO: el estado es el de hoy, no el del día medido.
    it('una medición hecha cuando estaba vigente muestra el estado de hoy', () =>
      enCatalogo(async (e) => {
        await guardarDetector(
          e.con,
          e.a,
          valido({ fechaCalibracion: dia(-400), fechaVencimiento: dia(-30) }),
        );
        await conSerie(e, 'QA-DET-1', dia(-60));
        expect((await verSerie(e, 'QA-DET-1', dia(-60))).detector?.estado).toBe(
          'vencida',
        );
      }));

    // Y al revés: medido con el certificado vencido, renovado después.
    it('una medición hecha con el certificado vencido no avisa si ya se renovó', () =>
      enCatalogo(async (e) => {
        await guardarDetector(
          e.con,
          e.a,
          valido({ fechaCalibracion: dia(-30), fechaVencimiento: dia(300) }),
        );
        await conSerie(e, 'QA-DET-1', dia(-60));
        expect((await verSerie(e, 'QA-DET-1', dia(-60))).detector?.estado).toBe(
          'vigente',
        );
      }));
  });
});
