/**
 * SIG-216 · HU-09-T03: integrar la descarga y verificar CP-028 y RQ-18
 * (padre SIG-37, HU-09 «Exportar las alarmas por rango a Excel»).
 *
 * CP-028 pide que las celdas del Excel reproduzcan exactamente los valores de
 * la pantalla, con las mismas unidades. Desde HU-09 el libro tiene además una
 * hoja de alarmas, así que aquí se comprueban también los criterios del padre:
 *   1. La exportación incluye el rango y los filtros visibles de gas, equipo
 *      y fechas.
 *   2. Hay una fila por alarma con inicio, fin, duración, valor y límite.
 *
 * Nada de lo que se compara es una copia: la jornada se siembra en una
 * transacción que siempre se deshace, `serie()` y `alarmasRango()` de
 * producción responden lo que respondería el API (pasado por JSON, como llega
 * al navegador), y el libro lo arma el mismo código del frontend que usa el
 * botón (`bloques-alarmas.ts` y `exportar-horas.ts`). El .xlsx con formato lo
 * escribe `libro-excel.ts`, el mismo del botón, con el exceljs 4.4.0 del
 * backend (la misma versión que el frontend), y se lee de vuelta. Lo único que
 * no corre es el clic de descarga del navegador.
 *
 * Sin DATABASE_URL los casos quedan omitidos, no aprobados.
 */
import { randomUUID } from 'node:crypto';
import * as dotenv from 'dotenv';
import ExcelJS from 'exceljs';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';
import { AnalisisDatosService } from './analisis-datos.service';
import {
  bloquesDeAlarmas,
  claveAlarmaTabla,
  filasDeBloques,
} from '../../../../frontend/app/(espacios)/espacios/[codigo]/(app)/analisis-datos/bloques-alarmas';
import {
  contenidoExport,
  libroHoras,
  type FiltrosExport,
} from '../../../../frontend/app/(espacios)/espacios/[codigo]/(app)/analisis-datos/exportar-horas';
import { escribirLibro } from '../../../../frontend/app/(espacios)/espacios/[codigo]/(app)/analisis-datos/libro-excel';
import { fmtValor } from '../../../../frontend/app/(espacios)/espacios/[codigo]/(app)/analisis-datos/formato';

dotenv.config({ quiet: true });

const hayBase = !!process.env.DATABASE_URL;
const describeBase = hayBase ? describe : describe.skip;
if (!hayBase)
  console.warn('Sin DATABASE_URL: CP-028 queda omitido, no aprobado.');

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

type Lectura = [string, number];
type Celda = string | number | null;

/**
 * Lo que la prueba lee de la serie que recibe el navegador. Los tipos del
 * frontend importan con su alias `@/`, que el backend no resuelve: se declara
 * aquí lo justo para leerla.
 */
interface SerieFront {
  equipo: string;
  gas: string;
  unidad: string;
  umbral: { limiteInferior: number | null; limiteSuperior: number | null };
  intervalos: Array<{
    t: string;
    v: number | null;
    min: number | null;
    max: number | null;
    lecturas: number;
  }>;
  horas: Array<{
    hora: string;
    lecturas: number;
    minimo: number | null;
    promedio: number | null;
    maximo: number | null;
  }>;
}

const EQUIPO = 'QA-CP028-01';
const DIA = '2026-08-24';

const GASES = {
  H2S: {
    gas: 'H2S',
    unidad: 'ppm',
    inferior: null,
    superior: 10,
    evacuacion: 15,
  },
  O2: {
    gas: 'O2',
    unidad: '%vol',
    inferior: 19.5,
    superior: 23.5,
    evacuacion: null,
  },
} as const;

const iso = (ms: number) =>
  new Date(ms).toISOString().slice(0, 19).replace('T', ' ');

/** Lecturas cada 5 min de 06:00 a 09:00 que suben y bajan, para que el promedio no sea trivial. */
const fondo = (base: number, paso: number): Lectura[] =>
  Array.from(
    { length: 37 },
    (_, i): Lectura => [
      iso(Date.parse(`${DIA}T06:00:00Z`) + i * 300_000),
      Math.round((base + (i % 4) * paso) * 1000) / 1000,
    ],
  );

/** Sale a `valor` en `hhmmss`, sigue fuera 10 s y vuelve a `vuelta` a los 14 s. */
const cruce = (hhmmss: string, valor: number, vuelta: number): Lectura[] => {
  const t = Date.parse(`${DIA}T${hhmmss}Z`);
  return [
    [iso(t), valor],
    [iso(t + 10_000), valor - 0.4],
    [iso(t + 14_000), vuelta],
  ];
};

/** H₂S: dos alarmas, una dentro del rango y otra después. O₂: una caída dentro. */
const LECTURAS = {
  H2S: [
    ...fondo(0.4, 0.15),
    ...cruce('06:39:14', 12.345, 0.6),
    ...cruce('08:20:00', 11, 0.6),
  ],
  O2: [...fondo(20.8, 0.05), ...cruce('07:10:00', 19.1, 20.9)],
};

/** Lo que el higienista eligió en la pantalla. */
const RANGO = { desde: `${DIA}T06:00:00`, hasta: `${DIA}T08:00:00` };
const BLOQUE_MIN = 30;

class Deshacer<T> extends Error {
  constructor(readonly salida: T) {
    super('rollback de la jornada de prueba');
  }
}

/** Siembra la jornada, corre `fn` con el servicio de producción y lo deshace todo. */
async function enJornada<T>(
  fn: (svc: AnalisisDatosService) => Promise<T>,
): Promise<T> {
  const codigo = `QA-CP028-${randomUUID().slice(0, 8)}`;
  try {
    await db.transaction(async (tx) => {
      const [programa] = (await tx.execute(sql`
        INSERT INTO programas (nombre, codigo) VALUES ('QA CP-028', ${codigo}) RETURNING id
      `)) as unknown as { id: string }[];
      const [importacion] = (await tx.execute(sql`
        INSERT INTO gas_importaciones (programa_id, nombre_archivo)
        VALUES (${programa.id}, 'qa-cp028.xlsx') RETURNING id
      `)) as unknown as { id: string }[];
      for (const u of Object.values(GASES)) {
        await tx.execute(sql`
          INSERT INTO gas_umbrales (programa_id, gas, unidad, limite_inferior, limite_superior, evacuacion)
          VALUES (${programa.id}, ${u.gas}, ${u.unidad}, ${u.inferior}, ${u.superior}, ${u.evacuacion})
        `);
      }
      let n = 0;
      const filas = (Object.keys(GASES) as Array<keyof typeof GASES>).flatMap(
        (g) =>
          LECTURAS[g].map(
            ([t, v]) =>
              sql`(${programa.id}, ${importacion.id}, ${g}, ${EQUIPO}, ${t}::timestamp, ${v},
                 ${GASES[g].unidad}, false, ${`qa028${String(n++).padStart(6, '0')}`})`,
          ),
      );
      await tx.execute(sql`
        INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, fecha_local,
                                  valor, unidad, es_prueba, hash)
        VALUES ${sql.join(filas, sql`, `)}
      `);
      const svc = Object.assign(
        Object.create(AnalisisDatosService.prototype) as AnalisisDatosService,
        { db: tx, programaId: () => Promise.resolve(programa.id) },
      );
      throw new Deshacer(await fn(svc));
    });
  } catch (e) {
    if (e instanceof Deshacer) return e.salida as T;
    throw e;
  }
  throw new Error('la transacción hizo COMMIT: no debería llegar aquí');
}

/** Lo que llega al navegador: la respuesta del API pasada por JSON. */
const comoJson = <T>(v: unknown) => JSON.parse(JSON.stringify(v)) as T;

/** Arma el libro exactamente como el botón, para un rango y bloque. */
async function exportar(
  rango: { desde: string; hasta: string },
  bloqueMin: number,
) {
  return enJornada(async (svc) => {
    const serie = comoJson<SerieFront>(
      await svc.serie({ equipo: EQUIPO, gas: 'H2S', desde: DIA, hasta: DIA }),
    );
    const r = comoJson<
      Awaited<ReturnType<AnalisisDatosService['alarmasRango']>>
    >(await svc.alarmasRango({ equipo: EQUIPO, ...rango }));
    const todas = await svc.alarmasRango({
      equipo: EQUIPO,
      desde: `${DIA}T00:00:00`,
      hasta: `${DIA}T23:55:00`,
    });
    const filas = filasDeBloques(
      bloquesDeAlarmas(rango.desde, rango.hasta, bloqueMin, r.alarmas as never),
      serie.intervalos,
    );
    // El registro de la jornada justificó la alarma de H₂S.
    const justificadas = new Map<string, string | null>(
      r.alarmas
        .filter((a) => a.gas === 'H2S')
        .map((a) => [
          claveAlarmaTabla(a as never),
          'Purga de la línea de muestreo',
        ]),
    );
    const filtros: FiltrosExport = {
      equipo: serie.equipo,
      gas: serie.gas,
      unidad: serie.unidad,
      fechas: { desde: `${DIA}T00:00:00`, hasta: `${DIA}T23:59:59` },
      rango,
      bloqueMin,
    };
    const contenido = contenidoExport({
      filas,
      serie,
      bloqueMin,
      justificacionPorAlarma: justificadas,
      truncado: r.truncado,
    });
    return {
      serie,
      alarmasApi: r.alarmas,
      todas: todas.alarmas,
      filas,
      filtros,
      contenido,
      libro: libroHoras(contenido, serie, filtros),
    };
  });
}

/**
 * La tabla de una hoja: lo que va debajo de la fila de cabecera que empieza
 * por `primera`. Los filtros de arriba tienen dos o tres celdas; la cabecera,
 * todas las columnas.
 */
function tabla(filas: Celda[][], primera: string) {
  const i = filas.findIndex((f) => f[0] === primera && f.length > 4);
  if (i < 0) throw new Error(`la hoja no tiene la cabecera «${primera}»`);
  const cabecera = filas[i] as string[];
  const cuerpo = filas.slice(i + 1);
  const col = (nombre: string) => {
    const j = cabecera.findIndex(
      (c) => c === nombre || c.startsWith(`${nombre} (`),
    );
    if (j < 0) throw new Error(`falta la columna «${nombre}»`);
    return j;
  };
  return { cabecera, cuerpo, col };
}

const filtro = (filas: Celda[][], nombre: string) =>
  filas.find((f) => f[0] === nombre);
const enPantalla = (iso: string) => iso.slice(0, 19).replace('T', ' ');

describeBase('QA · exportar las alarmas por rango a Excel', () => {
  jest.setTimeout(60_000);

  let x: Awaited<ReturnType<typeof exportar>>;
  beforeAll(async () => {
    x = await exportar(RANGO, BLOQUE_MIN);
  });

  describe('CP-028 · el Excel reproduce el rango, los filtros, las alarmas y los valores de la pantalla', () => {
    it('la jornada sembrada tiene tres alarmas y solo dos empiezan en el rango elegido', () => {
      expect(x.todas.map((a) => `${a.gas} ${a.inicio.slice(11)}`)).toEqual([
        'H2S 06:39:14',
        'O2 07:10:00',
        'H2S 08:20:00',
      ]);
      expect(x.alarmasApi.map((a) => a.inicio.slice(11))).toEqual([
        '06:39:14',
        '07:10:00',
      ]);
    });

    it('el libro trae la hoja de alarmas y la tabla por bloques del gas', () => {
      expect(x.libro.hojas.map((h) => h.nombre)).toEqual([
        'Alarmas',
        'H₂S hora a hora',
      ]);
    });

    it('criterio 1: las dos hojas llevan el equipo, el gas, las fechas de la página y el rango', () => {
      for (const h of x.libro.hojas) {
        expect(filtro(h.filas, 'Equipo')).toEqual(['Equipo', EQUIPO]);
        expect(filtro(h.filas, 'Gas')).toEqual(['Gas', 'H₂S']);
        expect(filtro(h.filas, 'Unidad')).toEqual([
          'Unidad',
          'ppm = partes por millón',
        ]);
        expect(filtro(h.filas, 'Fechas de la página')).toEqual([
          'Fechas de la página',
          `${DIA} 00:00`,
          `${DIA} 23:59`,
        ]);
        expect(filtro(h.filas, 'Rango de la tabla')).toEqual([
          'Rango de la tabla',
          `${DIA} 06:00`,
          `${DIA} 08:00`,
          'hasta las 07:59:59 (las 08:00 ya son del siguiente rango)',
        ]);
        expect(filtro(h.filas, 'Bloque')).toEqual(['Bloque', '30 min']);
      }
    });

    it('criterio 1: el nombre del archivo lleva el equipo, el gas y el rango', () => {
      expect(x.libro.nombre).toBe(
        `hora-a-hora-${EQUIPO}-H2S-${DIA}_0600_a_${DIA}_0800.xlsx`,
      );
    });

    it('la hoja de alarmas explica cada unidad que usan sus filas', () => {
      expect(filtro(x.libro.hojas[0].filas, 'Unidades de las alarmas')).toEqual(
        [
          'Unidades de las alarmas',
          'ppm = partes por millón · %vol = porcentaje del volumen de aire',
        ],
      );
    });

    it('criterio 2: una fila por alarma del rango, la de las 08:20 fuera', () => {
      const { cuerpo, col } = tabla(x.libro.hojas[0].filas, 'Gas');
      expect(cuerpo).toHaveLength(x.alarmasApi.length);
      expect(cuerpo.map((f) => f[col('Inicio')])).not.toContain(
        `${DIA} 08:20:00`,
      );
    });

    it('criterio 2: cada fila tiene el inicio, el fin, la duración, el valor y el límite del API', () => {
      const { cuerpo, col } = tabla(x.libro.hojas[0].filas, 'Gas');
      x.alarmasApi.forEach((a, i) => {
        const f = cuerpo[i];
        expect(f[col('Inicio')]).toBe(enPantalla(a.inicio));
        expect(f[col('Fin')]).toBe(enPantalla(a.fin));
        expect(f[col('Duración')]).toBe(a.duracionSeg);
        expect(f[col('Valor')]).toBe(Math.round(a.pico * 100) / 100);
        expect(f[col('Valor a las')]).toBe(enPantalla(a.picoEn));
        expect(f[col('Límite')]).toBe(a.umbral);
        expect(f[col('Unidad')]).toBe(a.unidad);
      });
      // Los valores concretos de la jornada, para que el caso no pase con
      // dos listas vacías iguales.
      // 12.35 ppm pasa el punto de ajuste de 10 sin llegar a la evacuación
      // de 15: es la alarma baja, igual que en el registro de la jornada.
      expect(
        cuerpo.map((f) => [
          f[col('Gas')],
          f[col('Nivel')],
          f[col('Valor')],
          f[col('Límite')],
          f[col('Unidad')],
        ]),
      ).toEqual([
        ['H₂S', 'Alarma baja', 12.35, 10, 'ppm'],
        ['O₂', 'Alarma baja', 18.7, 19.5, '%vol'],
      ]);
      expect(cuerpo.map((f) => f[col('Duración')])).toEqual([14, 14]);
    });

    it('la justificación de la alarma es la del registro de la jornada', () => {
      const { cuerpo, col } = tabla(x.libro.hojas[0].filas, 'Gas');
      expect(cuerpo.map((f) => f[col('Justificación')])).toEqual([
        'Purga de la línea de muestreo',
        '',
      ]);
    });

    it('cada bloque del rango es una fila, con el mínimo, el promedio y el máximo que pinta la tabla', () => {
      const { cuerpo, col } = tabla(x.libro.hojas[1].filas, 'Inicio');
      expect(cuerpo).toHaveLength(4);
      x.filas.forEach((f, i) => {
        const fila = cuerpo[i];
        expect(fila[col('Inicio')]).toBe(enPantalla(f.inicio).slice(0, 16));
        expect(fila[col('Fin')]).toBe(enPantalla(f.fin).slice(0, 16));
        expect(fila[col('Lecturas')]).toBe(f.lecturas);
        // La pantalla escribe `fmtValor(v)`; la celda, al mostrarse con el
        // mismo formato, tiene que decir lo mismo.
        for (const [nombre, v] of [
          ['Mínimo', f.minimo],
          ['Promedio', f.promedio],
          ['Máximo', f.maximo],
        ] as const) {
          expect(fmtValor(fila[col(nombre)] as number | null)).toBe(
            fmtValor(v),
          );
        }
      });
    });

    it('las columnas de valores llevan la unidad del gas, como la pantalla', () => {
      const { cabecera } = tabla(x.libro.hojas[1].filas, 'Inicio');
      for (const nombre of ['Mínimo', 'Promedio', 'Máximo'])
        expect(cabecera).toContain(`${nombre} (${x.serie.unidad})`);
    });

    it('el contador de alarmas de cada bloque es el de la pantalla', () => {
      const { cuerpo, col } = tabla(x.libro.hojas[1].filas, 'Inicio');
      expect(cuerpo.map((f) => f[col('Alarmas')])).toEqual([
        '',
        '1 alarma · H₂S',
        '1 alarma · O₂',
        '',
      ]);
      expect(cuerpo.map((f) => f[col('Estado')])[1]).toContain('Sobre máximo');
    });

    it('con bloques de 1 h sobre la jornada, cada fila es la hora de la tabla hora a hora', async () => {
      const h = await exportar(
        { desde: `${DIA}T06:00:00`, hasta: `${DIA}T10:00:00` },
        60,
      );
      const { cuerpo, col } = tabla(h.libro.hojas[1].filas, 'Inicio');
      const horas = h.serie.horas.filter((y) => y.lecturas > 0);
      expect(cuerpo).toHaveLength(horas.length);
      horas.forEach((hora, i) => {
        expect(cuerpo[i][col('Inicio')]).toBe(
          enPantalla(hora.hora).slice(0, 16),
        );
        expect(fmtValor(cuerpo[i][col('Mínimo')] as number)).toBe(
          fmtValor(hora.minimo),
        );
        expect(fmtValor(cuerpo[i][col('Promedio')] as number)).toBe(
          fmtValor(hora.promedio),
        );
        expect(fmtValor(cuerpo[i][col('Máximo')] as number)).toBe(
          fmtValor(hora.maximo),
        );
      });
    });

    describe('el .xlsx que se descarga', () => {
      let leido: ExcelJS.Workbook;
      beforeAll(async () => {
        const datos = await escribirLibro(ExcelJS, x.libro, x.serie.umbral);
        leido = new ExcelJS.Workbook();
        await leido.xlsx.load(datos);
      });

      /** '' y null son la misma celda vacía al leer de vuelta. */
      const vacia = (c: unknown) => (c === '' || c === undefined ? null : c);
      const hoja = (nombre: string) => {
        const ws = leido.getWorksheet(nombre);
        if (!ws) throw new Error(`falta la hoja «${nombre}»`);
        return ws;
      };
      const fondo = (ws: ExcelJS.Worksheet, fila: number, col: number) =>
        (ws.getCell(fila, col).fill as ExcelJS.FillPattern | undefined)?.fgColor
          ?.argb;

      it('devuelve las mismas celdas que el libro, hoja por hoja', () => {
        expect(leido.worksheets.map((w) => w.name)).toEqual(
          x.libro.hojas.map((h) => h.nombre),
        );
        for (const h of x.libro.hojas) {
          const ws = hoja(h.nombre);
          h.filas.forEach((fila, i) =>
            fila.forEach((valor, j) =>
              expect([i, j, vacia(ws.getCell(i + 1, j + 1).value)]).toEqual([
                i,
                j,
                vacia(valor),
              ]),
            ),
          );
        }
      });

      it('la cabecera de la tabla queda fija, con filtro y en pizarra', () => {
        for (const h of x.libro.hojas) {
          const ws = hoja(h.nombre);
          expect(ws.views[0]).toMatchObject({
            state: 'frozen',
            ySplit: h.cabecera + 1,
          });
          expect(ws.autoFilter).toBeTruthy();
          expect(fondo(ws, h.cabecera + 1, 1)).toBe('FF1E293B');
        }
      });

      it('el nivel de cada alarma y el estado de cada bloque llevan el color de la pantalla', () => {
        const [alarmas, bloques] = x.libro.hojas;
        const a = tabla(alarmas.filas, 'Gas');
        // Las dos alarmas son bajas (punto de ajuste): ámbar.
        a.cuerpo.forEach((_, k) =>
          expect(
            fondo(
              hoja(alarmas.nombre),
              alarmas.cabecera + 2 + k,
              a.col('Nivel') + 1,
            ),
          ).toBe('FFFEF3C7'),
        );
        const b = tabla(bloques.filas, 'Inicio');
        const sobre = b.cuerpo.findIndex((f) =>
          String(f[b.col('Estado')]).includes('Sobre máximo'),
        );
        expect(sobre).toBeGreaterThanOrEqual(0);
        expect(
          fondo(
            hoja(bloques.nombre),
            bloques.cabecera + 2 + sobre,
            b.col('Estado') + 1,
          ),
        ).toBe('FFFEE2E2');
      });
    });
  });
});
