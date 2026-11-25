/**
 * Ejecución QA de los casos del libro `QA_Casos_de_Prueba_y_RTM.xlsx` que
 * tratan de la entrada de datos (Jorge Luis Sacayco Rojas, 2026-09-30):
 * CP-003 la jornada completa de cinco archivos, CP-005 el reporte de otro
 * equipo colado en el lote, CP-006 el CSV de Crowcon, CP-009 el aviso de
 * huecos y cobertura, CP-020 los límites del equipo frente al estándar y
 * CP-034 lo que se lleva por delante borrar una importación.
 *
 * Todos necesitan base: lo que se quiere verificar no es el parser
 * —eso ya lo fija `analisis-datos.parser.spec.ts`— sino qué queda guardado
 * cuando los cinco exports describen el mismo turno. La regla que importa
 * (una lectura vive una sola vez y se anota en tantos archivos como la
 * traigan) vive en el `ON CONFLICT (programa_id, hash)` de `guardarArchivo`
 * y en la tabla puente `gas_lectura_fuentes`; reproducirla en TypeScript
 * sería probar la copia.
 *
 * Los libros se arman en memoria y se pasan por `importarLote`, que es el
 * mismo método que llama el controlador. Todo ocurre dentro de una
 * transacción que SIEMPRE se deshace: no queda ni el programa ni una lectura,
 * ni siquiera cuando el caso falla.
 *
 * Sin DATABASE_URL los seis casos quedan omitidos, no aprobados.
 */
import { randomUUID } from 'node:crypto';
import * as dotenv from 'dotenv';
import * as ExcelJS from 'exceljs';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';
import { programaContextoStorage } from '../../common/programa-contexto';
import { AnalisisDatosService, CADENCIA_MIN } from './analisis-datos.service';
import { REFERENCIA_SSO } from './umbrales/analisis-datos-umbrales';
import { FUENTE_O2 } from './umbrales/normas-gases.catalogo';

dotenv.config({ quiet: true });

const hayBase = !!process.env.DATABASE_URL;
const describeBase = hayBase ? describe : describe.skip;
if (!hayBase) {
  console.warn(
    'Sin DATABASE_URL: CP-003, CP-005, CP-006, CP-009, CP-020 y CP-034 ' +
      'quedan omitidos, no aprobados.',
  );
}

let cx: ReturnType<typeof postgres>;
let db: ReturnType<typeof drizzle>;

beforeAll(() => {
  if (!hayBase) return;
  cx = postgres(process.env.DATABASE_URL!, { max: 1 });
  db = drizzle(cx);
});
afterAll(async () => {
  if (cx) await cx.end();
});

// ─────────────────────────────────────────────────────────────────────────────
// Los cinco exports de una jornada, armados en memoria.

const EQUIPO = '3571044063';
const OTRO_EQUIPO = '3571099999';
const DETECTOR_CROWCON = [
  { clave: 'archivo:0', numeroSerie: 'QA-CROWCON-01', registrar: true },
];

/** Un libro de una sola hoja: encabezado y filas, como sale de la consola. */
async function libro(
  encabezado: string[],
  filas: unknown[][],
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Export');
  ws.addRow(encabezado);
  filas.forEach((f) => ws.addRow(f));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Instante de la jornada de referencia: `hhmm` local del 2026-08-24. */
const t = (hh: number, mm: number) =>
  `2026-08-24 ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`;

/**
 * Las lecturas del turno, cada 5 min de 06:00 a 06:55. Son las mismas que
 * describen los tres exports obligatorios: el valor no cambia según quién lo
 * cuente, y de eso trata CP-003.
 */
const TURNO: Array<[number, number, number]> = Array.from(
  { length: 12 },
  (_, i) => [6, i * 5, 19.8 - (i % 3) * 0.1],
);

/** STEL.xlsx: el export largo, una fila por lectura, con STEL/TWA del equipo. */
const largo = (equipo = EQUIPO, lecturas = TURNO) =>
  libro(
    [
      'Date/Time',
      'Device ID',
      'Sensor Type',
      'Sensor Reading',
      'Peak Reading',
      'STEL Reading',
      'TWA Reading',
      'Sensor Units',
    ],
    lecturas.map(([hh, mm, v]) => [
      t(hh, mm),
      equipo,
      'O2',
      v,
      '',
      0.8,
      0.3,
      '%vol',
    ]),
  );

/** DeviceLog.xlsx: el ancho que trae el Event Type. */
const deviceLog = (equipo = EQUIPO, lecturas = TURNO) =>
  libro(
    [
      'Date/Time',
      'Event Type',
      'Device ID',
      'Sensor 1 Type',
      'Sensor 1 Reading',
      'Sensor 1 Unit',
    ],
    lecturas.map(([hh, mm, v]) => [
      t(hh, mm),
      'Location',
      equipo,
      'O2',
      v,
      '%vol',
    ]),
  );

/** DATA <n.º de serie>.xlsx: el Device Report, que escribe la unidad "vol". */
const deviceReport = (equipo = EQUIPO, lecturas = TURNO) =>
  libro(
    [
      'User_DateTime',
      'Event_Type',
      'Unit_ID',
      'Sensor_1_Gas',
      'Sensor_1_Reading',
      'Sensor_1_Unit',
    ],
    lecturas.map(([hh, mm, v]) => [
      t(hh, mm),
      'Location',
      equipo,
      'O2',
      v,
      'vol',
    ]),
  );

/**
 * PROMEDIO.xlsx: el pivot que solo entra por sus columnas de límite. Los
 * Low/High van tal como los escribe la consola de Blackline, que para el O₂
 * son imposibles como punto de ajuste: un "mínimo" de 25 %vol por encima del
 * "máximo" de 22.5. De eso trata CP-020.
 */
const O2_LOW_EQUIPO = 25;
const O2_HIGH_EQUIPO = 22.5;
const pivotPromedio = () =>
  libro(
    [
      'User',
      'Incident Date',
      'Sensor Type',
      'Promedio de Sensor Reading (Err Adj)',
      'Units',
      'Promedio de Low Limit',
      'Promedio de High Limit',
      'Over Limit',
    ],
    [
      [
        EQUIPO,
        '2026-08-24 05:39 AM',
        'O2',
        19.9,
        '%vol',
        O2_LOW_EQUIPO,
        O2_HIGH_EQUIPO,
        0,
      ],
    ],
  );

/** TWA.xlsx: el único archivo que declara el TWA Limit del equipo. */
const pivotTwa = () =>
  libro(
    [
      'User',
      'Incident Date',
      'Sensor Type',
      'Promedio de TWA Reading',
      'Units',
      'Promedio de TWA Limit',
      'Over Limit',
    ],
    [[EQUIPO, '2026-08-24 05:39 AM', 'H2S', 0.4, 'ppm', 10, 0]],
  );

/** Los cinco de la jornada 2026-08-24, con el nombre que traen de la consola. */
async function jornadaCompleta(): Promise<
  Array<{ buffer: Buffer; nombreArchivo: string }>
> {
  return [
    { buffer: await largo(), nombreArchivo: 'STEL.xlsx' },
    { buffer: await deviceLog(), nombreArchivo: 'DeviceLog.xlsx' },
    { buffer: await deviceReport(), nombreArchivo: `DATA ${EQUIPO}.xlsx` },
    { buffer: await pivotPromedio(), nombreArchivo: 'PROMEDIO.xlsx' },
    { buffer: await pivotTwa(), nombreArchivo: 'TWA.xlsx' },
  ];
}

// ─────────────────────────────────────────────────────────────────────────────
// Harness: un programa vacío dentro de una transacción que se deshace.

/**
 * Señal de que el caso terminó y la transacción tiene que deshacerse. No es un
 * fallo: es la única forma de que `db.transaction` haga ROLLBACK.
 */
class Deshacer<T> extends Error {
  constructor(readonly salida: T) {
    super('rollback de la importación de QA');
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * El servicio de producción apuntando al programa recién creado. Se le da la
 * transacción como base: ejecuta su propio SQL, no una versión de laboratorio.
 */
const servicioDe = (tx: Tx, programaId: string): AnalisisDatosService =>
  Object.assign(
    Object.create(AnalisisDatosService.prototype) as AnalisisDatosService,
    {
      db: tx,
      programaId: () => Promise.resolve(programaId),
    },
  );

/** Crea un programa sin una sola lectura, corre `fn` contra él y lo deshace. */
async function enProgramaVacio<T>(
  fn: (svc: AnalisisDatosService, tx: Tx, programaId: string) => Promise<T>,
  conUmbralAprobado = false,
  /** HU-34: norma del espacio (programas.norma_gases); sin ella no hay siembra. */
  normaGases: string | null = null,
): Promise<T> {
  const codigo = `QA-IMP-${randomUUID().slice(0, 8)}`;
  try {
    await db.transaction(async (tx) => {
      const [programa] = (await tx.execute(sql`
        INSERT INTO programas (nombre, codigo, es_demo, norma_gases)
        VALUES ('QA importación', ${codigo}, TRUE, ${normaGases})
        RETURNING id
      `)) as unknown as { id: string }[];
      if (conUmbralAprobado) {
        await tx.execute(sql`
          INSERT INTO gas_umbrales
            (programa_id, gas, unidad, limite_inferior, limite_superior, umbral_cambio, fuente_norma)
          VALUES (${programa.id}, 'O2', '%vol', 19.5, 23.5, 0.5, 'SSOst0026 6.1.5.A')
        `);
      }
      throw new Deshacer(
        await programaContextoStorage.run(
          {
            id: programa.id,
            codigo,
            esDemo: true,
            plantillaCodigo: null,
          },
          async () => {
            const [tipo] =
              await tx.execute(sql`INSERT INTO tipos_equipo (nombre, programa_id)
              VALUES ('Detector de gases', ${programa.id}) RETURNING id`);
            await tx.execute(sql`INSERT INTO equipos (tipo_equipo_id, numero_serie, marca, programa_id)
              VALUES (${tipo.id}, ${EQUIPO}, 'Blackline', ${programa.id})`);
            return fn(servicioDe(tx, programa.id), tx, programa.id);
          },
        ),
      );
    });
  } catch (e) {
    if (e instanceof Deshacer) return e.salida as T;
    throw e;
  }
  throw new Error('la transacción hizo COMMIT: no debería llegar aquí');
}

// ─────────────────────────────────────────────────────────────────────────────

// El título de este describe no puede nombrar ningún caso: `qa-trazabilidad`
// se queda con el primer CP-nnn de los títulos padre, así que listarlos aquí
// le atribuiría a uno solo las pruebas de los cuatro.
describeBase('QA · entrada de datos de Análisis de Datos', () => {
  jest.setTimeout(60_000);

  describe('CP-003 · la jornada completa de cinco archivos', () => {
    it('un programa nuevo conserva los límites del detector sin adoptar la referencia de CV', async () => {
      const fila = await enProgramaVacio(async (svc, tx, programaId) => {
        await svc.importarLote(await jornadaCompleta(), null);
        const [umbral] = (await tx.execute(sql`
          SELECT limite_inferior::float8 AS minimo, limite_superior::float8 AS maximo,
                 fuente_norma, limite_inferior_equipo::float8 AS minimo_equipo
          FROM gas_umbrales WHERE programa_id = ${programaId} AND gas = 'O2'
        `)) as unknown as Array<{
          minimo: number | null;
          maximo: number | null;
          fuente_norma: string | null;
          minimo_equipo: number | null;
        }>;
        return umbral;
      });
      expect(fila).toEqual({
        minimo: null,
        maximo: null,
        fuente_norma: null,
        minimo_equipo: O2_LOW_EQUIPO,
      });
    });

    it('el espacio con norma SSOst0026 la siembra con su fuente al importar un gas por primera vez', async () => {
      const fila = await enProgramaVacio(
        async (svc, tx, programaId) => {
          await svc.importarLote(await jornadaCompleta(), null);
          const [umbral] = (await tx.execute(sql`
          SELECT limite_inferior::float8 AS minimo, limite_superior::float8 AS maximo,
                 fuente_norma, limite_inferior_equipo::float8 AS minimo_equipo
          FROM gas_umbrales WHERE programa_id = ${programaId} AND gas = 'O2'
        `)) as unknown as Array<{
            minimo: number | null;
            maximo: number | null;
            fuente_norma: string | null;
            minimo_equipo: number | null;
          }>;
          return umbral;
        },
        false,
        REFERENCIA_SSO,
      );
      expect(fila).toEqual({
        minimo: 19.5,
        maximo: 23.5,
        // e3fc68cf: la cita del O₂ declara que su máximo aún no tiene fuente validada (OBS-02).
        fuente_norma: FUENTE_O2,
        minimo_equipo: O2_LOW_EQUIPO,
      });
    });

    it('una importación posterior conserva los límites propios del espacio', async () => {
      const fila = await enProgramaVacio(
        async (svc, tx, programaId) => {
          await tx.execute(sql`
          INSERT INTO gas_umbrales
            (programa_id, gas, unidad, limite_inferior, limite_superior, umbral_cambio, fuente_norma)
          VALUES (${programaId}, 'O2', '%vol', 18.5, 23, 0.5, 'Procedimiento propio de prueba')
        `);
          await svc.importarLote(await jornadaCompleta(), null);
          const [umbral] = (await tx.execute(sql`
          SELECT limite_inferior::float8 AS minimo, limite_superior::float8 AS maximo, fuente_norma
          FROM gas_umbrales WHERE programa_id = ${programaId} AND gas = 'O2'
        `)) as unknown as Array<{
            minimo: number;
            maximo: number;
            fuente_norma: string;
          }>;
          return umbral;
        },
        false,
        REFERENCIA_SSO,
      );
      expect(fila).toEqual({
        minimo: 18.5,
        maximo: 23,
        fuente_norma: 'Procedimiento propio de prueba',
      });
    });

    it('reconoce los cinco, y la lectura que traen tres archivos se guarda una sola vez', async () => {
      const { lote, lecturas, fuentes } = await enProgramaVacio(
        async (svc, tx, programaId) => {
          const lote = await svc.importarLote(await jornadaCompleta(), null);
          const [{ n: lecturas }] = (await tx.execute(sql`
          SELECT COUNT(*)::int AS n FROM gas_lecturas
          WHERE programa_id = ${programaId} AND gas = 'O2'
        `)) as unknown as { n: number }[];
          const [{ n: fuentes }] = (await tx.execute(sql`
          SELECT COUNT(*)::int AS n FROM gas_lectura_fuentes f
          JOIN gas_lecturas l ON l.id = f.lectura_id
          WHERE l.programa_id = ${programaId} AND l.gas = 'O2'
        `)) as unknown as { n: number }[];
          return { lote, lecturas, fuentes };
        },
      );

      // Los cinco entran y ninguno se rechaza.
      expect(lote.archivos).toHaveLength(5);
      expect(lote.archivos.filter((a) => a.error === null)).toHaveLength(5);
      expect(lote.archivos.map((a) => a.tipoExport).sort()).toEqual([
        'device-log',
        'device-report',
        'largo',
        'pivot-promedio',
        'pivot-twa',
      ]);

      // El turno tiene 12 instantes y los tres obligatorios describen los
      // mismos: 12 lecturas guardadas, no 36.
      expect(lecturas).toBe(TURNO.length);
      // Y cada una queda anotada en los tres archivos que la traen.
      expect(fuentes).toBe(TURNO.length * 3);
    });

    it('el segundo y el tercer export no suman filas nuevas: las cuenta como duplicadas', async () => {
      const archivos = await enProgramaVacio(
        async (svc) =>
          (await svc.importarLote(await jornadaCompleta(), null)).archivos,
      );
      const porTipo = (tipo: string) =>
        archivos.find((a) => a.tipoExport === tipo)!.importacion!;

      // Quien llega primero las importa; los otros dos las reconocen.
      const obligatorios = ['largo', 'device-log', 'device-report'].map(
        porTipo,
      );
      const importadas = obligatorios.reduce(
        (s, i) => s + i.filasImportadas,
        0,
      );
      const duplicadas = obligatorios.reduce(
        (s, i) => s + i.filasDuplicadas,
        0,
      );
      expect(importadas).toBe(TURNO.length);
      expect(duplicadas).toBe(TURNO.length * 2);
    });

    it('la cobertura queda completa: lecturas, eventos, exposición y límites', async () => {
      const cobertura = await enProgramaVacio(
        async (svc) =>
          (await svc.importarLote(await jornadaCompleta(), null)).cobertura,
      );
      expect(cobertura.origen).toBe('blackline');
      expect(cobertura.falta).toEqual([]);
      expect(cobertura.cubierto.sort()).toEqual([
        'eventos',
        'exposicion',
        'lecturas',
        'limites',
      ]);
      // Y ninguna jornada a medias: el equipo tiene sus tres obligatorios.
      expect(cobertura.jornadasIncompletas).toEqual([]);
    });
  });

  describe('CP-020 · los límites del equipo no desplazan los límites configurados', () => {
    /**
     * El caso crítico de RQ-12. El export de Blackline declara para el O₂ un
     * "Low Limit" de 25 %vol y un "High Limit" de 22.5: leídos como puntos de
     * ajuste no significan nada (el mínimo por encima del máximo), y si el
     * módulo los adoptara, una jornada entera de 19.8 %vol —aire normal— se
     * informaría como deficiencia de oxígeno permanente. Se importan para
     * poder contrastarlos, nunca para evaluar con ellos.
     */
    it('el umbral aprobado previamente permanece, y el del equipo se guarda aparte', async () => {
      const { lote, fila } = await enProgramaVacio(
        async (svc, tx, programaId) => {
          const lote = await svc.importarLote(await jornadaCompleta(), null);
          const [fila] = (await tx.execute(sql`
          SELECT limite_inferior::float8 AS min, limite_superior::float8 AS max, fuente_norma,
                 limite_inferior_equipo::float8 AS min_eq, limite_superior_equipo::float8 AS max_eq,
                 fuente_equipo
          FROM gas_umbrales WHERE programa_id = ${programaId} AND gas = 'O2'
        `)) as unknown as Array<{
            min: number;
            max: number;
            fuente_norma: string;
            min_eq: number;
            max_eq: number;
            fuente_equipo: string;
          }>;
          return { lote, fila };
        },
        true,
      );

      // Lo vigente es la fila configurada antes de importar, con su cita.
      expect(fila.min).toBe(19.5);
      expect(fila.max).toBe(23.5);
      expect(fila.fuente_norma).toBe('SSOst0026 6.1.5.A');
      // Lo del equipo queda en su propia columna, diciendo de qué archivo salió.
      expect(fila.min_eq).toBe(O2_LOW_EQUIPO);
      expect(fila.max_eq).toBe(O2_HIGH_EQUIPO);
      expect(fila.fuente_equipo).toBe('PROMEDIO.xlsx');
      // Y viajan a la pantalla por el canal de comparación, no por el de evaluación.
      expect(lote.limitesEquipo).toContainEqual(
        expect.objectContaining({
          gas: 'O2',
          limiteInferior: O2_LOW_EQUIPO,
          limiteSuperior: O2_HIGH_EQUIPO,
        }),
      );
    });

    it('los KPI y la tabla hora a hora evalúan contra el 19.5 configurado, no contra el 25 del equipo', async () => {
      const serie = await enProgramaVacio(async (svc) => {
        await svc.importarLote(await jornadaCompleta(), null);
        return svc.serie({
          equipo: EQUIPO,
          gas: 'O2',
          desde: '2026-08-24',
          hasta: '2026-08-24',
        });
      }, true);

      // El umbral que acompaña a la serie —el mismo que usan los KPI, la tabla
      // y el informe— es el que ya estaba configurado en el programa.
      expect(serie.umbral.limiteInferior).toBe(19.5);
      expect(serie.umbral.limiteSuperior).toBe(23.5);

      // La jornada entera está entre 19.6 y 19.8 %vol: aire normal. Con el
      // "mínimo" de 25 del equipo, las 12 horas saldrían en deficiencia.
      const valores = serie.puntos.map(([, v]) => v);
      expect(Math.min(...valores)).toBeGreaterThan(19.5);
      expect(Math.max(...valores)).toBeLessThan(O2_LOW_EQUIPO);
      expect(
        serie.horas.every((h) => h.minimo === null || h.minimo >= 19.5),
      ).toBe(true);
    });

    it('ninguna hora sale fuera de límite por los valores del equipo', async () => {
      const estado = await enProgramaVacio(async (svc) => {
        await svc.importarLote(await jornadaCompleta(), null);
        return svc.estadoGases({
          equipo: EQUIPO,
          desde: '2026-08-24',
          hasta: '2026-08-24',
        });
      });

      const o2 = estado.find((e) => e.gas === 'O2');
      expect(o2).toBeDefined();
      expect(o2!.horasConDatos).toBe(1);
      // Contra el estándar la jornada no cruza nada. Contra el "mínimo" de 25
      // %vol del export, esta misma hora saldría fuera.
      expect(o2!.horasFuera).toBe(0);
    });
  });

  describe('CP-005 · el reporte de otro equipo colado en el lote', () => {
    it('no importa nada y el mensaje nombra al equipo intruso y lo que le falta', async () => {
      const error = await enProgramaVacio(async (svc) => {
        const archivos = await jornadaCompleta();
        archivos.push({
          buffer: await deviceReport(OTRO_EQUIPO),
          nombreArchivo: `DATA ${OTRO_EQUIPO}.xlsx`,
        });
        return svc.importarLote(archivos, null).then(
          () => null,
          (e: Error) => e.message,
        );
      });

      expect(error).not.toBeNull();
      // El intruso se nombra por su número de serie y se dice qué le falta
      // para ser una jornada propia; el equipo de la jornada no aparece,
      // porque a él no le falta nada.
      expect(error).toContain(OTRO_EQUIPO);
      expect(error).toMatch(/le falta/);
      expect(error).toMatch(/STEL/);
      expect(error).toMatch(/Device Log/);
      expect(error).toMatch(/No se importó nada/);
    });

    it('la base queda intacta: no se guarda ni la parte buena del lote', async () => {
      const lecturas = await enProgramaVacio(async (svc, tx, programaId) => {
        const archivos = await jornadaCompleta();
        archivos.push({
          buffer: await deviceReport(OTRO_EQUIPO),
          nombreArchivo: `DATA ${OTRO_EQUIPO}.xlsx`,
        });
        await svc.importarLote(archivos, null).catch(() => null);
        const [{ n }] = (await tx.execute(sql`
          SELECT COUNT(*)::int AS n FROM gas_lecturas WHERE programa_id = ${programaId}
        `)) as unknown as { n: number }[];
        return n;
      });
      // El juego obligatorio se valida antes de guardar: o entra la jornada
      // entera o no entra nada.
      expect(lecturas).toBe(0);
    });
  });

  describe('CP-006 · el CSV de Crowcon', () => {
    /** Una lectura por minuto de 08:00 a 08:29, como las graba la consola. */
    const csvCrowcon = () =>
      Buffer.from(
        [
          'Time,O2 (%vol),PID (ppm)',
          ...Array.from(
            { length: 30 },
            (_, i) =>
              `24/ago./2026 08:${String(i).padStart(2, '0')}:00,${(20.8 - (i % 4) * 0.1).toFixed(1)},${(i % 3) * 0.2}`,
          ),
        ].join('\r\n'),
        'utf8',
      );

    it('entra solo, sin pedirle los obligatorios de Blackline, y registra la serie confirmada', async () => {
      const { lote, equipos } = await enProgramaVacio(
        async (svc, tx, programaId) => {
          const lote = await svc.importarLote(
            [{ buffer: csvCrowcon(), nombreArchivo: 'Bocamina-3.csv' }],
            null,
            false,
            DETECTOR_CROWCON,
          );
          const filas = (await tx.execute(sql`
          SELECT DISTINCT equipo FROM gas_lecturas WHERE programa_id = ${programaId}
        `)) as unknown as { equipo: string }[];
          return { lote, equipos: filas.map((f) => f.equipo) };
        },
      );

      expect(lote.archivos).toHaveLength(1);
      expect(lote.archivos[0].error).toBeNull();
      expect(lote.archivos[0].tipoExport).toBe('crowcon');
      // El CSV no trae identificador: la persona confirma su serie al importar.
      expect(equipos).toEqual(['QA-CROWCON-01']);
      // Y no se le reclama el juego de Blackline, que su consola no exporta.
      expect(lote.cobertura.origen).toBe('crowcon');
      expect(lote.cobertura.falta).toEqual([]);
    });

    it('guarda las 30 lecturas por minuto de cada gas, sin promediarlas al entrar', async () => {
      const filas = await enProgramaVacio(async (svc, tx, programaId) => {
        await svc.importarLote(
          [{ buffer: csvCrowcon(), nombreArchivo: 'Bocamina-3.csv' }],
          null,
          false,
          DETECTOR_CROWCON,
        );
        return (await tx.execute(sql`
          SELECT gas, COUNT(*)::int AS n,
                 (EXTRACT(EPOCH FROM (MAX(fecha_local) - MIN(fecha_local))) / 60)::int AS periodo
          FROM gas_lecturas WHERE programa_id = ${programaId}
          GROUP BY gas ORDER BY gas
        `)) as unknown as Array<{ gas: string; n: number; periodo: number }>;
      });

      expect(filas.map((f) => f.gas)).toEqual(['O2', 'PID']);
      // 30 minutos, una lectura por minuto y por gas.
      expect(filas.every((f) => f.n === 30 && f.periodo === 29)).toBe(true);
    });

    it('la serie se dibuja en la malla de 5 min aunque el detector grabe cada minuto', async () => {
      const serie = await enProgramaVacio(async (svc) => {
        await svc.importarLote(
          [{ buffer: csvCrowcon(), nombreArchivo: 'Bocamina-3.csv' }],
          null,
          false,
          DETECTOR_CROWCON,
        );
        return svc.serie({
          equipo: 'QA-CROWCON-01',
          gas: 'O2',
          desde: '2026-08-24',
          hasta: '2026-08-24',
        });
      });

      expect(serie.origen).toBe('crowcon');
      // Las crudas conservan su cadencia de un minuto...
      expect(serie.puntosTotales).toBe(30);
      // ...pero la malla de análisis es la de siempre: 6 bloques de 5 min para
      // media hora, cada uno con el promedio de sus 5 lecturas.
      expect(serie.cadenciaMin).toBe(CADENCIA_MIN);
      expect(serie.intervalos).toHaveLength(6);
      expect(serie.intervalos.every((b) => b.v !== null)).toBe(true);
    });
  });

  describe('CP-009 · huecos y cobertura de la jornada', () => {
    /**
     * Una jornada con los dos silencios que hay que saber distinguir:
     *
     * - 06:00-06:55 los tres obligatorios graban cada 5 min.
     * - 07:00-07:55 solo graba el largo: el Device Log calla, pero la serie
     *   combinada no tiene hueco, porque el STEL.xlsx lo cubre entero.
     * - 08:00-08:55 vuelven los tres.
     * - 09:00-09:55 no graba nadie: ese es el hueco real de la jornada.
     * - 10:00-10:25 vuelven los tres.
     */
    const tramo = (
      hh: number,
      n: number,
      v: number,
    ): Array<[number, number, number]> =>
      Array.from({ length: n }, (_, i) => [hh, i * 5, v]);

    const TODOS = [
      ...tramo(6, 12, 19.8),
      ...tramo(8, 12, 19.6),
      ...tramo(10, 6, 19.9),
    ];
    const SOLO_LARGO = tramo(7, 12, 19.7);

    const jornadaConHuecos = async () => [
      {
        buffer: await largo(EQUIPO, [...TODOS, ...SOLO_LARGO]),
        nombreArchivo: 'STEL.xlsx',
      },
      {
        buffer: await deviceLog(EQUIPO, TODOS),
        nombreArchivo: 'DeviceLog.xlsx',
      },
      {
        buffer: await deviceReport(EQUIPO, TODOS),
        nombreArchivo: `DATA ${EQUIPO}.xlsx`,
      },
    ];

    const serieDeLaJornada = () =>
      enProgramaVacio(async (svc) => {
        await svc.importarLote(await jornadaConHuecos(), null);
        return svc.serie({
          equipo: EQUIPO,
          gas: 'O2',
          desde: '2026-08-24',
          hasta: '2026-08-24',
        });
      });

    it('el hueco real de la jornada se lista, y el del archivo suelto se aparta como cubierto', async () => {
      const serie = await serieDeLaJornada();

      // Un solo hueco real: de 08:55 a 10:00, cuando no grabó ningún archivo.
      expect(serie.huecos).toHaveLength(1);
      expect(serie.huecos[0].inicio).toBe('2026-08-24T08:55:00');
      expect(serie.huecos[0].fin).toBe('2026-08-24T10:00:00');
      expect(serie.huecos[0].minutos).toBe(65);

      // El silencio del Device Log entre 06:55 y 08:00 no es un hueco de la
      // jornada: el STEL.xlsx lo cubre, y así se informa para que nadie abra
      // el archivo suelto y crea que faltan datos.
      const cubierto = serie.huecosCubiertos.find(
        (h) => h.archivo === 'DeviceLog.xlsx',
      );
      expect(cubierto).toBeDefined();
      expect(cubierto!.inicio).toBe('2026-08-24T06:55:00');
      expect(cubierto!.fin).toBe('2026-08-24T08:00:00');
      expect(cubierto!.cubiertoPor).toContain('STEL.xlsx');

      // Y el tramo que ya figura como hueco real no se presenta además como
      // cubierto: se cuenta una sola vez.
      expect(
        serie.huecosCubiertos.some(
          (c) =>
            c.inicio < serie.huecos[0].fin && serie.huecos[0].inicio < c.fin,
        ),
      ).toBe(false);
    });

    it('la cobertura de cada hora dice cuántos minutos se midieron de los 60', async () => {
      const serie = await serieDeLaJornada();
      const cobertura = (hh: string) =>
        serie.horas.find((h) => h.hora.endsWith(`T${hh}:00:00`))?.coberturaMin;

      // 06, 07 y 08 están completas (12 intervalos × 5 min); 09 figura con
      // cobertura 0 —la hora existe y se midió nada, que no es lo mismo que
      // no existir— y 10 solo llega a la media hora.
      expect(cobertura('06')).toBe(60);
      expect(cobertura('07')).toBe(60);
      expect(cobertura('08')).toBe(60);
      expect(cobertura('09')).toBe(0);
      expect(cobertura('10')).toBe(30);
    });

    /**
     * OBS-03. Cuando el silencio de un archivo empieza antes del hueco real y
     * termina dentro de él, la pantalla no dice nada de la parte que sí estaba
     * cubierta: el descarte por solape es de toda la fila, no del trozo que se
     * pisa. Se deja fijado porque es el comportamiento de hoy, y porque el
     * error va del lado seguro —nunca hace desaparecer un hueco, solo deja de
     * tranquilizar sobre un tramo que sí tenía datos—.
     */
    it('el silencio de un archivo que además se pisa con el hueco real no se informa como cubierto', async () => {
      // El Device Log calla de 06:55 a 10:00: la primera hora la cubre el
      // STEL.xlsx, la última es el hueco real de la jornada.
      const serie = await enProgramaVacio(async (svc) => {
        await svc.importarLote(
          [
            {
              buffer: await largo(EQUIPO, [
                ...tramo(6, 12, 19.8),
                ...SOLO_LARGO,
                ...tramo(10, 6, 19.9),
              ]),
              nombreArchivo: 'STEL.xlsx',
            },
            {
              buffer: await deviceLog(EQUIPO, [
                ...tramo(6, 12, 19.8),
                ...tramo(10, 6, 19.9),
              ]),
              nombreArchivo: 'DeviceLog.xlsx',
            },
            {
              buffer: await deviceReport(EQUIPO, [
                ...tramo(6, 12, 19.8),
                ...tramo(10, 6, 19.9),
              ]),
              nombreArchivo: `DATA ${EQUIPO}.xlsx`,
            },
          ],
          null,
        );
        return svc.serie({
          equipo: EQUIPO,
          gas: 'O2',
          desde: '2026-08-24',
          hasta: '2026-08-24',
        });
      });

      // El hueco real se informa igual: eso no se pierde.
      expect(serie.huecos).toHaveLength(1);
      expect(serie.huecos[0].inicio).toBe('2026-08-24T07:55:00');
      expect(serie.huecos[0].fin).toBe('2026-08-24T10:00:00');
      // Pero de los 60 min del Device Log que el STEL.xlsx sí cubría no se
      // dice nada.
      expect(
        serie.huecosCubiertos.filter((h) => h.archivo === 'DeviceLog.xlsx'),
      ).toHaveLength(0);
    });
  });

  describe('CP-034 · borrar una importación y lo que no se lleva por delante', () => {
    const RANGO = { desde: '2026-08-24', hasta: '2026-08-24' };
    const HORA = '2026-08-24T06:00:00';
    const NOTA = 'Nota escrita antes de borrar el archivo.';

    /**
     * Una jornada importada de verdad —los cinco archivos, con sus lecturas
     * compartidas en `gas_lectura_fuentes`— y encima lo que escribió una
     * persona: la nota de la hora y el registro de la jornada. Es lo que el
     * caso manda revisar después de borrar.
     */
    async function conJornadaYNotas<T>(
      fn: (
        svc: AnalisisDatosService,
        tx: Tx,
        programaId: string,
        importaciones: Array<{ id: string; tipoExport: string }>,
      ) => Promise<T>,
    ): Promise<T> {
      return enProgramaVacio(async (svc, tx, programaId) => {
        const lote = await svc.importarLote(await jornadaCompleta(), null);
        await svc.guardarJustificacion(
          { equipo: EQUIPO, gas: 'O2', hora: HORA, texto: NOTA },
          null,
        );
        await svc.guardarRegistroSeguridad(
          {
            equipo: EQUIPO,
            fecha: '2026-08-24',
            horaInicio: '06:00',
            horaFin: '06:55',
            monitorista: 'Trabajador de prueba',
            acompanante: null,
            evacuacion: false,
            evacuacionHora: null,
            comunicadoA: null,
            comunicacionHora: null,
            observaciones: null,
          },
          null,
        );
        const importaciones = lote.archivos
          .filter((a) => a.importacion !== null)
          .map((a) => ({
            id: a.importacion!.id,
            tipoExport: a.tipoExport,
          }));
        return fn(svc, tx, programaId, importaciones);
      });
    }

    it('borrar uno de los tres obligatorios no se lleva las lecturas que los otros también traen', async () => {
      const { antes, despues, nota } = await conJornadaYNotas(
        async (svc, tx, programaId, importaciones) => {
          const contar = async () => {
            const [{ n }] = (await tx.execute(sql`
              SELECT COUNT(*)::int AS n FROM gas_lecturas
              WHERE programa_id = ${programaId} AND gas = 'O2'
            `)) as unknown as { n: number }[];
            return n;
          };
          const antes = await contar();
          // El largo es el que llegó primero, así que es el que tiene el
          // `importacion_id` de casi todas las lecturas.
          const largo = importaciones.find((i) => i.tipoExport === 'largo')!;
          await svc.eliminarImportacion(largo.id);
          return {
            antes,
            despues: await contar(),
            nota: (
              await svc.serie({ equipo: EQUIPO, gas: 'O2', ...RANGO })
            ).horas.find((h) => h.hora === HORA)?.justificacion,
          };
        },
      );

      // Las 12 siguen ahí: el Device Log y el Device Report las respaldan, y
      // al borrar el largo pasaron a apuntar a uno de ellos.
      expect(antes).toBe(TURNO.length);
      expect(despues).toBe(TURNO.length);
      // Y la nota de la hora sigue puesta, porque la hora sigue existiendo.
      expect(nota).toBe(NOTA);
    });

    it('borrar los tres obligatorios deja la serie sin lecturas y los KPI se recalculan', async () => {
      const { series, horasConDatos, exposicion, estado } =
        await conJornadaYNotas(async (svc, _tx, _programaId, importaciones) => {
          for (const i of importaciones) await svc.eliminarImportacion(i.id);
          const serie = await svc.serie({
            equipo: EQUIPO,
            gas: 'O2',
            ...RANGO,
          });
          return {
            series: (await svc.resumen()).series,
            horasConDatos: serie.horas.filter((h) => h.lecturas > 0).length,
            exposicion: serie.exposicion.lecturas,
            estado: await svc.estadoGases({ equipo: EQUIPO, ...RANGO }),
          };
        });

      // El equipo desaparece del selector: sin lecturas no hay serie que elegir.
      expect(series).toEqual([]);
      // La tabla no tiene una sola hora con datos y los KPI parten de cero: no
      // se quedan con el número que tenían antes de borrar.
      expect(horasConDatos).toBe(0);
      expect(exposicion).toBe(0);
      expect(estado).toEqual([]);
    });

    it('lo que escribió la persona no se borra con el archivo, pero deja de mostrarse', async () => {
      const { notasEnBase, registrosEnBase, horasConNota, jornadas } =
        await conJornadaYNotas(async (svc, tx, programaId, importaciones) => {
          for (const i of importaciones) await svc.eliminarImportacion(i.id);
          const [{ n: notasEnBase }] = (await tx.execute(sql`
              SELECT COUNT(*)::int AS n FROM gas_justificaciones
              WHERE programa_id = ${programaId}
            `)) as unknown as { n: number }[];
          const [{ n: registrosEnBase }] = (await tx.execute(sql`
              SELECT COUNT(*)::int AS n FROM gas_registro_seguridad
              WHERE programa_id = ${programaId}
            `)) as unknown as { n: number }[];
          const serie = await svc.serie({
            equipo: EQUIPO,
            gas: 'O2',
            ...RANGO,
          });
          return {
            notasEnBase,
            registrosEnBase,
            horasConNota: serie.horas.filter((h) => h.justificacion !== null)
              .length,
            jornadas: await svc.seguridad({ equipo: EQUIPO, ...RANGO }),
          };
        });

      // La regla del módulo es que lo escrito a mano sobrevive al archivo: si
      // mañana se vuelve a subir el mismo día, la nota sigue en su hora y no
      // hay que volver a escribirla.
      expect(notasEnBase).toBe(1);
      expect(registrosEnBase).toBe(1);
      // Pero no se muestra sola por ahí: sin lecturas no hay hora que la lleve
      // ni jornada que listar, así que no queda un registro huérfano visible.
      expect(horasConNota).toBe(0);
      expect(jornadas).toEqual([]);
    });

    it('borrar una importación que no es de este programa no borra nada', async () => {
      const error = await conJornadaYNotas(async (svc) =>
        svc.eliminarImportacion(randomUUID()).then(
          () => null,
          (e: Error) => e.message,
        ),
      );
      expect(error).toMatch(/no encontrada/i);
    });
  });

  /**
   * Regresión de DEF-05, que salió de PE-08. Si el proceso muere entre dos
   * archivos del lote, lo ya confirmado se queda —el lote son cinco
   * transacciones seguidas, no una— y la jornada acaba sin uno de los tres
   * obligatorios.
   *
   * Lo que hacía el defecto grave no era eso, sino que nadie lo decía: el
   * checklist de cobertura razona por aportes, y el Device Log y el Device
   * Report aportan los dos `lecturas` y `eventos`, así que con uno solo la
   * lista sale entera. La pantalla mostraba «Los exports importados cubren
   * todo lo que la plataforma sabe leer» con un obligatorio ausente y sus
   * lecturas perdidas.
   *
   * Aquí se reproduce el estado que deja el corte —borrando el archivo, que en
   * base es indistinguible de que nunca hubiera llegado— y se comprueba que
   * ahora se avisa. El corte de verdad, matando el proceso, lo mide
   * `scripts/qa-pe08-corte.ts`.
   */
  describe('DEF-05 · una jornada a la que le falta un obligatorio se avisa', () => {
    /** La jornada completa menos el archivo `tipo`, como tras el corte. */
    const sinElArchivo = (tipo: string) =>
      enProgramaVacio(async (svc) => {
        const lote = await svc.importarLote(await jornadaCompleta(), null);
        const sobra = lote.archivos.find((a) => a.tipoExport === tipo)!;
        await svc.eliminarImportacion(sobra.importacion!.id);
        return svc.cobertura();
      });

    it('sin el Device Report la cobertura ya no dice que esté todo cubierto', async () => {
      const cobertura = await sinElArchivo('device-report');

      // Este es el caso que engañaba: por aportes no falta nada, porque el
      // Device Log cubre `lecturas` y `eventos` él solo.
      expect(cobertura.falta).toEqual([]);
      // Y aun así la jornada está a medias, y ahora se dice.
      expect(cobertura.jornadasIncompletas).toHaveLength(1);
      const [j] = cobertura.jornadasIncompletas;
      expect(j.equipo).toBe(EQUIPO);
      expect(j.faltan).toEqual(['device-report']);
      // Con el nombre que le da la consola, para que se sepa cuál volver a subir.
      expect(j.nombres.join(' ')).toMatch(/Device Report/);
    });

    it('sin el Device Log pasa lo mismo, y se nombra al que falta', async () => {
      const cobertura = await sinElArchivo('device-log');
      expect(cobertura.falta).toEqual([]);
      expect(cobertura.jornadasIncompletas).toHaveLength(1);
      expect(cobertura.jornadasIncompletas[0].faltan).toEqual(['device-log']);
    });

    it('sin el STEL se avisa por los dos caminos: falta el aporte y falta el archivo', async () => {
      const cobertura = await sinElArchivo('largo');
      // El largo es el único que trae exposición, así que este sí se veía antes.
      expect(cobertura.falta).toEqual(['exposicion']);
      expect(cobertura.jornadasIncompletas[0].faltan).toEqual(['largo']);
    });

    it('perder un pivot no deja la jornada a medias: los opcionales no cuentan', async () => {
      const cobertura = await sinElArchivo('pivot-promedio');
      // El TWA.xlsx sigue cubriendo los límites, así que no falta ni el aporte.
      expect(cobertura.falta).toEqual([]);
      expect(cobertura.jornadasIncompletas).toEqual([]);
    });

    it('un CSV de Crowcon no tiene que traer los tres de Blackline', async () => {
      const cobertura = await enProgramaVacio(async (svc) => {
        await svc.importarLote(
          [
            {
              buffer: Buffer.from(
                'Time,O2 (%vol)\r\n24/ago./2026 08:00:00,20.8\r\n',
                'utf8',
              ),
              nombreArchivo: 'Bocamina-3.csv',
            },
          ],
          null,
          false,
          DETECTOR_CROWCON,
        );
        return svc.cobertura();
      });
      expect(cobertura.origen).toBe('crowcon');
      expect(cobertura.jornadasIncompletas).toEqual([]);
    });

    it('un programa sin nada importado no tiene jornadas a medias', async () => {
      const cobertura = await enProgramaVacio((svc) => svc.cobertura());
      expect(cobertura.jornadasIncompletas).toEqual([]);
    });
  });
  // HT-89 / SIG-758: el aislamiento por programa también vale para los datos,
  // no solo para el permiso. Dos programas en la misma transacción, con la
  // misma jornada en el mismo equipo: lo importado en uno no se ve en el otro.
  describe('HT-89 · lo importado en un programa no se ve en otro', () => {
    it('la misma jornada en dos programas se guarda aparte y cada resumen ve solo lo suyo', async () => {
      const codigo = () => `QA-AIS-${randomUUID().slice(0, 8)}`;
      let salida: {
        a: number;
        b: number;
        resumenA: number;
        resumenB: number;
        vacioB: number;
      } | null = null;
      try {
        await db.transaction(async (tx) => {
          const crear = async () => {
            const [p] = (await tx.execute(sql`
              INSERT INTO programas (nombre, codigo) VALUES ('QA aislamiento', ${codigo()})
              RETURNING id
            `)) as unknown as { id: string }[];
            // Desde bb498d0c (HU-03) el detector debe estar en el catálogo del
            // programa para importar sin confirmación, igual que en enProgramaVacio.
            const [tipo] =
              await tx.execute(sql`INSERT INTO tipos_equipo (nombre, programa_id)
              VALUES ('Detector de gases', ${p.id}) RETURNING id`);
            await tx.execute(sql`INSERT INTO equipos (tipo_equipo_id, numero_serie, marca, programa_id)
              VALUES (${tipo.id}, ${EQUIPO}, 'Blackline', ${p.id})`);
            return p.id;
          };
          const idA = await crear();
          const idB = await crear();
          const svcA = servicioDe(tx, idA);
          const svcB = servicioDe(tx, idB);
          const cuenta = async (id: string) => {
            const [{ n }] = (await tx.execute(sql`
              SELECT COUNT(*)::int AS n FROM gas_lecturas WHERE programa_id = ${id}
            `)) as unknown as { n: number }[];
            return n;
          };

          // El catálogo de detectores se lee en el contexto del programa.
          const en = <T>(id: string, fn: () => Promise<T>) =>
            programaContextoStorage.run(
              { id, codigo: codigo(), esDemo: false, plantillaCodigo: null },
              fn,
            );

          await en(idA, async () =>
            svcA.importarLote(await jornadaCompleta(), null),
          );
          const a = await cuenta(idA);
          const vacioB = await cuenta(idB);

          // Mismo hash en otro programa: no es duplicado, es otra jornada.
          const loteB = await en(idB, async () =>
            svcB.importarLote(await jornadaCompleta(), null),
          );
          expect(loteB.archivos.filter((x) => x.error === null)).toHaveLength(
            5,
          );
          const b = await cuenta(idB);
          const resumenA = (await svcA.resumen()).importaciones.length;
          const resumenB = (await svcB.resumen()).importaciones.length;
          salida = { a, b, resumenA, resumenB, vacioB };
          throw new Deshacer(null);
        });
      } catch (e) {
        if (!(e instanceof Deshacer)) throw e;
      }

      expect(salida).not.toBeNull();
      const r = salida!;
      // Importar en A no deja nada en B.
      expect(r.vacioB).toBe(0);
      expect(r.a).toBeGreaterThan(0);
      // B guarda su propia copia completa, sin tomar la de A por duplicada,
      // y A no cambia al importar en B.
      expect(r.b).toBe(r.a);
      // Cada programa lista solo sus cinco importaciones.
      expect(r.resumenA).toBe(5);
      expect(r.resumenB).toBe(5);
    });
  });
});
