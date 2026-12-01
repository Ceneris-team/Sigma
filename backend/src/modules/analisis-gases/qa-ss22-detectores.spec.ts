/**
 * QA · SS-22 (HU-21 del tablero SS, mismo catálogo que SIG HU-22 / SIG-816):
 * registro y almacenamiento de detectores tras SS-83 (`2fe4e99d`).
 *
 *   CA-01. Campos obligatorios y regla de identificación única definidos.
 *   CA-02. El registro y almacenamiento funciona.
 *   CA-03. Existen el formulario y la consulta (Playwright: qa/sigma/playwright_ss22).
 *   CA-04. Se prueban registros válidos, duplicados y datos incompletos.
 *
 * Dos capas:
 *   1. Sin base: `GuardarDetectorDto` pasado por un ValidationPipe con las
 *      mismas opciones que el global de `app.module.ts`, y `validarDetector`.
 *   2. Con base (DATABASE_URL): tablas reales dentro de una transacción que
 *      siempre se deshace; la concurrencia necesita COMMIT, así que usa un
 *      programa propio que se borra en `finally` y se comprueba que no quede.
 *
 * Lo ya cubierto por SIG HU-22 (SIG:CP-047 a CP-054, CP-064) no se repite:
 * corre como regresión (RG-116) en `qa-hu22-detectores.spec.ts`.
 * Sin DATABASE_URL las pruebas de base quedan omitidas, no aprobadas.
 */
import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ValidationPipe,
} from '@nestjs/common';
import * as dotenv from 'dotenv';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import {
  consultarDetectores,
  guardarDetector,
  hoyLima,
  validarDetector,
  type EntradaDetector,
} from './detectores';
import { GuardarDetectorDto } from './dto/guardar-detector.dto';

dotenv.config({ quiet: true });

const dia = (delta: number) =>
  new Date(Date.parse(`${hoyLima()}T00:00:00Z`) + delta * 86_400_000)
    .toISOString()
    .slice(0, 10);
const valido = (cambios: Record<string, unknown> = {}) =>
  ({
    serie: 'QA-SS22-1',
    marca: 'Blackline',
    modelo: 'G7c',
    fechaCalibracion: dia(-100),
    fechaVencimiento: dia(200),
    ...cambios,
  }) as EntradaDetector;

/** Igual al APP_PIPE de app.module.ts. */
const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});
const porDto = (cuerpo: unknown) =>
  pipe.transform(cuerpo, { type: 'body', metatype: GuardarDetectorDto });
const mensajesDto = async (cuerpo: unknown): Promise<string[]> => {
  try {
    await porDto(cuerpo);
  } catch (e) {
    if (e instanceof BadRequestException)
      return [
        (e.getResponse() as { message: string[] | string }).message,
      ].flat();
    throw e;
  }
  return [];
};
/** Lo que el servicio haría después del DTO: el DTO y luego validarDetector. */
const capaCompleta = async (cuerpo: unknown) =>
  validarDetector(await porDto(cuerpo));

describe('QA · SS-22 HU-21 registro de detectores (sin base)', () => {
  describe('CP-321 · CA-01: campos obligatorios definidos', () => {
    it.each([
      'serie',
      'marca',
      'modelo',
      'fechaCalibracion',
      'fechaVencimiento',
    ])(
      'sin %s: 400 con un mensaje en español que nombra el campo',
      async (campo) => {
        const cuerpo = valido();
        delete (cuerpo as unknown as Record<string, unknown>)[campo];
        const msj = await mensajesDto(cuerpo);
        expect(msj.length).toBeGreaterThan(0);
        const nombre = {
          serie: 'serie',
          marca: 'marca',
          modelo: 'modelo',
          fechaCalibracion: 'calibración',
          fechaVencimiento: 'vencimiento',
        }[campo]!;
        expect(msj.join(' ')).toContain(nombre);
        expect(msj.join(' ')).not.toMatch(/should|must|property/i);
        expect(() => validarDetector(cuerpo)).toThrow(BadRequestException);
      },
    );

    it.each([
      'serie',
      'marca',
      'modelo',
      'fechaCalibracion',
      'fechaVencimiento',
    ])('%s vacío o solo espacios: 400', async (campo) => {
      for (const v of ['', '   ', '\t ']) {
        await expect(
          capaCompleta(valido({ [campo]: v })),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(() => validarDetector(valido({ [campo]: v }))).toThrow(
          BadRequestException,
        );
      }
    });

    it.each([
      ['omitido', undefined],
      ['null', null],
      ['vacío', ''],
      ['solo espacios', '   '],
    ])('el último bump es opcional: %s queda en null', async (_n, bump) => {
      const cuerpo = valido();
      if (bump !== undefined)
        (cuerpo as unknown as Record<string, unknown>).ultimoBump = bump;
      await expect(capaCompleta(cuerpo)).resolves.toMatchObject({
        ultimoBump: null,
      });
    });

    it('recorta los extremos de los textos y de las fechas', async () => {
      await expect(
        capaCompleta(
          valido({
            serie: '  DET-01 ',
            marca: ' Blackline ',
            modelo: ' G7 ',
            fechaCalibracion: ` ${dia(-5)} `,
            ultimoBump: ` ${dia(-1)}T08:00 `,
          }),
        ),
      ).resolves.toMatchObject({
        serie: 'DET-01',
        marca: 'Blackline',
        modelo: 'G7',
        fechaCalibracion: dia(-5),
        ultimoBump: `${dia(-1)}T08:00`,
      });
    });

    it('programaId en el cuerpo se rechaza: el programa sale del contexto', async () => {
      const msj = await mensajesDto(valido({ programaId: randomUUID() }));
      expect(msj.join(' ')).toMatch(/programaId/);
    });
  });

  describe('CP-324 · CA-04: datos inválidos que SS-83 debía cerrar', () => {
    it.each<[string, Record<string, unknown>]>([
      ['año 0000 en la calibración', { fechaCalibracion: '0000-01-01' }],
      ['año 0000 en el vencimiento', { fechaVencimiento: '0000-12-31' }],
      ['año 0000 en el bump', { ultimoBump: '0000-01-01T08:00' }],
      ['bump a las 24:00', { ultimoBump: `${dia(-1)}T24:00` }],
      ['bump a las 24:00:00', { ultimoBump: `${dia(-1)}T24:00:00` }],
      ['bump con minuto 60', { ultimoBump: `${dia(-1)}T23:60` }],
      ['bump con segundo 60', { ultimoBump: `${dia(-1)}T23:59:60` }],
      ['bump solo fecha', { ultimoBump: dia(-1) }],
      ['bump con zona horaria', { ultimoBump: `${dia(-1)}T08:00:00Z` }],
      ['bump con milisegundos', { ultimoBump: `${dia(-1)}T08:00:00.000` }],
      ['bump numérico', { ultimoBump: 123 }],
      ['bump objeto', { ultimoBump: { fecha: dia(-1) } }],
      ['bump booleano', { ultimoBump: true }],
      ['bump futuro', { ultimoBump: `${dia(1)}T00:00` }],
      ['serie numérica', { serie: 12345 }],
      ['marca objeto', { marca: { a: 1 } }],
      ['modelo arreglo', { modelo: ['G7'] }],
      ['fecha numérica', { fechaCalibracion: 20260101 }],
      ['29 de febrero no bisiesto', { fechaVencimiento: '2027-02-29' }],
      ['mes 13', { fechaVencimiento: '2027-13-01' }],
      ['día 32', { fechaCalibracion: '2026-01-32' }],
      ['fecha con hora', { fechaCalibracion: `${dia(-5)}T00:00` }],
      ['formato dd/mm/aaaa', { fechaCalibracion: '01/10/2026' }],
      [
        'vencimiento antes de la calibración',
        { fechaCalibracion: dia(-5), fechaVencimiento: dia(-6) },
      ],
      [
        'calibración futura',
        { fechaCalibracion: dia(1), fechaVencimiento: dia(400) },
      ],
      ['serie de 61', { serie: 'S'.repeat(61) }],
      ['marca de 101', { marca: 'M'.repeat(101) }],
      ['modelo de 151', { modelo: 'O'.repeat(151) }],
    ])('%s: 400 en el DTO y en validarDetector', async (_n, cambios) => {
      await expect(capaCompleta(valido(cambios))).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(() => validarDetector(valido(cambios))).toThrow(
        BadRequestException,
      );
    });

    it.each([
      ['null', null],
      ['arreglo', [valido()]],
      ['texto', 'DET-01'],
      ['número', 7],
    ])('cuerpo %s: validarDetector responde 400, no un 500', (_n, cuerpo) => {
      expect(() => validarDetector(cuerpo)).toThrow(BadRequestException);
    });

    it.each<[string, Record<string, unknown>]>([
      [
        'año 0001',
        { fechaCalibracion: '0001-01-01', fechaVencimiento: '0001-12-31' },
      ],
      ['29 de febrero bisiesto', { fechaVencimiento: '2028-02-29' }],
      ['bump 23:59:59 de ayer', { ultimoBump: `${dia(-1)}T23:59:59` }],
      ['bump 00:00 de hoy', { ultimoBump: `${dia(0)}T00:00` }],
      [
        'calibración y vencimiento de hoy',
        { fechaCalibracion: dia(0), fechaVencimiento: dia(0) },
      ],
      [
        'límites 60 / 100 / 150',
        {
          serie: 'S'.repeat(60),
          marca: 'M'.repeat(100),
          modelo: 'O'.repeat(150),
        },
      ],
      ['serie de 60 con tildes y eñes', { serie: 'Ñá'.repeat(30) }],
    ])('acepta el borde válido: %s', async (_n, cambios) => {
      await expect(capaCompleta(valido(cambios))).resolves.toBeDefined();
    });
  });
});

/* ------------------------------------------------------------------------ */

const hayBase = !!process.env.DATABASE_URL;
const describeBase = hayBase ? describe : describe.skip;
if (!hayBase)
  console.warn(
    'SS-22: pruebas con base omitidas sin DATABASE_URL, no aprobadas.',
  );

let cx: ReturnType<typeof postgres>;
let db: ReturnType<typeof drizzle>;
beforeAll(() => {
  if (!hayBase) return;
  cx = postgres(process.env.DATABASE_URL!, { max: 4, onnotice: () => {} });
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
const filas = <T>(r: unknown) => r as T[];

async function crearPrograma(
  c: { execute: Tx['execute'] },
  etiqueta = 'QA SS-22',
) {
  const [p] = filas<{ id: string }>(
    await c.execute(sql`
      INSERT INTO programas (nombre, codigo)
      VALUES (${etiqueta}, ${`QA-S22-${randomUUID().slice(0, 8)}`}) RETURNING id`),
  );
  return p.id;
}

interface Entorno {
  tx: Tx;
  con: Conexion;
  a: string;
  b: string;
  crudo: (p?: string) => Promise<Record<string, unknown>[]>;
}
async function enCatalogo<T>(fn: (e: Entorno) => Promise<T>): Promise<T> {
  try {
    await db.transaction(async (tx) => {
      const a = await crearPrograma(tx);
      const b = await crearPrograma(tx);
      throw new Deshacer(
        await fn({
          tx,
          con: tx,
          a,
          b,
          crudo: async (p = a) =>
            filas(
              await tx.execute(sql`
                SELECT serie, marca, modelo, fecha_calibracion::text fc, fecha_vencimiento::text fv,
                       ultimo_bump::text bump FROM gas_detectores WHERE programa_id = ${p} ORDER BY serie`),
            ),
        }),
      );
    });
  } catch (e) {
    if (e instanceof Deshacer) return e.salida as T;
    throw e;
  }
  throw new Error('la transacción hizo COMMIT');
}
const intentar = (tx: Tx, fn: (c: Conexion) => Promise<unknown>) =>
  tx.transaction((sp) => fn(sp as unknown as Conexion));

describeBase(
  'QA · SS-22 HU-21 registro de detectores (PostgreSQL real)',
  () => {
    describe('CP-322 · CA-01: identificación única por serie dentro del programa', () => {
      it.each([
        ['idéntica', 'DET-01'],
        ['en minúsculas', 'det-01'],
        ['con espacios exteriores', '  DET-01  '],
        ['con tabulador', '\tDet-01\t'],
      ])('serie repetida %s: 409 y sigue habiendo 1 fila', (_n, serie) =>
        enCatalogo(async (e) => {
          await guardarDetector(e.con, e.a, valido({ serie: 'DET-01' }));
          await expect(
            intentar(e.tx, (c) =>
              guardarDetector(c, e.a, valido({ serie, marca: 'Otra' })),
            ),
          ).rejects.toBeInstanceOf(ConflictException);
          const r = await e.crudo();
          expect(r).toHaveLength(1);
          expect(r[0].marca).toBe('Blackline');
        }),
      );

      it('el 409 explica que la serie ya existe en el programa', () =>
        enCatalogo(async (e) => {
          await guardarDetector(e.con, e.a, valido({ serie: 'DET-01' }));
          const err = await intentar(e.tx, (c) =>
            guardarDetector(c, e.a, valido({ serie: 'det-01' })),
          ).catch((x: unknown) => x);
          expect((err as Error).message).toMatch(/serie/i);
        }));

      it('la misma serie en otro programa sí se registra', () =>
        enCatalogo(async (e) => {
          await guardarDetector(e.con, e.a, valido({ serie: 'DET-01' }));
          await expect(
            guardarDetector(e.con, e.b, valido({ serie: 'DET-01' })),
          ).resolves.toMatchObject({ serie: 'DET-01' });
          expect(await e.crudo(e.a)).toHaveLength(1);
          expect(await e.crudo(e.b)).toHaveLength(1);
        }));

      it('series distintas solo por un espacio interior son detectores distintos', () =>
        enCatalogo(async (e) => {
          await guardarDetector(e.con, e.a, valido({ serie: 'DET 01' }));
          await expect(
            guardarDetector(e.con, e.a, valido({ serie: 'DET01' })),
          ).resolves.toBeDefined();
          expect(await e.crudo()).toHaveLength(2);
        }));
    });

    describe('CP-323 · CA-02: el registro válido queda almacenado', () => {
      it('guarda en gas_detectores los valores recortados y con sus tipos', () =>
        enCatalogo(async (e) => {
          const d = await guardarDetector(
            e.con,
            e.a,
            validarDetector(
              await porDto(
                valido({
                  serie: ' DET-ALM ',
                  marca: ' Crowcon ',
                  modelo: ' Gasman ',
                  ultimoBump: `${dia(-2)}T07:05`,
                }),
              ),
            ),
          );
          expect(d).toMatchObject({
            id: expect.any(String) as unknown,
            serie: 'DET-ALM',
            estado: 'vigente',
            ultimoBump: `${dia(-2)}T07:05:00`,
          });
          expect(await e.crudo()).toEqual([
            {
              serie: 'DET-ALM',
              marca: 'Crowcon',
              modelo: 'Gasman',
              fc: dia(-100),
              fv: dia(200),
              bump: `${dia(-2)} 07:05:00`,
            },
          ]);
          expect(await consultarDetectores(e.con, e.a)).toEqual([d]);
          expect(await consultarDetectores(e.con, e.b)).toEqual([]);
        }));

      it('año 0001 llega a PostgreSQL sin error (el 0000 ya no)', () =>
        enCatalogo(async (e) => {
          await guardarDetector(
            e.con,
            e.a,
            valido({
              fechaCalibracion: '0001-01-01',
              fechaVencimiento: '0001-12-31',
            }),
          );
          expect((await e.crudo())[0].fc).toBe('0001-01-01');
          await expect(
            intentar(e.tx, (c) =>
              guardarDetector(
                c,
                e.a,
                valido({ serie: 'X0', fechaCalibracion: '0000-01-01' }),
              ),
            ),
          ).rejects.toBeInstanceOf(BadRequestException);
        }));
    });

    describe('CP-324 · CA-04: lo inválido no llega a la tabla', () => {
      it.each<[string, Record<string, unknown>]>([
        ['año 0000', { fechaCalibracion: '0000-01-01' }],
        ['bump 24:00', { ultimoBump: `${dia(-1)}T24:00` }],
        ['serie numérica', { serie: 7 }],
        ['bump objeto', { ultimoBump: {} }],
        ['marca solo espacios', { marca: '   ' }],
        ['vencimiento 2027-02-29', { fechaVencimiento: '2027-02-29' }],
      ])('%s: 400 y 0 filas', (_n, cambios) =>
        enCatalogo(async (e) => {
          await expect(
            guardarDetector(e.con, e.a, valido(cambios)),
          ).rejects.toBeInstanceOf(BadRequestException);
          expect(await e.crudo()).toHaveLength(0);
        }),
      );
    });

    describe('CP-330 · CA-02: la edición aplica las mismas reglas', () => {
      it('no deja cambiar la serie, pero sí completar recortando', () =>
        enCatalogo(async (e) => {
          const d = await guardarDetector(
            e.con,
            e.a,
            valido({ serie: 'DET-ED' }),
          );
          await expect(
            intentar(e.tx, (c) =>
              guardarDetector(c, e.a, valido({ serie: 'DET-OTRO' }), d.id),
            ),
          ).rejects.toBeInstanceOf(BadRequestException);
          await expect(
            guardarDetector(
              e.con,
              e.a,
              valido({ serie: ' det-ed ', modelo: ' G7 Pro ' }),
              d.id,
            ),
          ).resolves.toMatchObject({ modelo: 'G7 Pro' });
        }));

      it.each<[string, Record<string, unknown>]>([
        ['año 0000', { fechaVencimiento: '0000-01-01' }],
        ['bump 24:00', { ultimoBump: `${dia(-1)}T24:00:00` }],
        ['modelo vacío', { modelo: ' ' }],
      ])('PUT con %s: 400 y el detector no cambia', (_n, cambios) =>
        enCatalogo(async (e) => {
          const d = await guardarDetector(
            e.con,
            e.a,
            valido({ serie: 'DET-ED' }),
          );
          const antes = await e.crudo();
          await expect(
            intentar(e.tx, (c) =>
              guardarDetector(
                c,
                e.a,
                valido({ serie: 'DET-ED', ...cambios }),
                d.id,
              ),
            ),
          ).rejects.toBeInstanceOf(BadRequestException);
          expect(await e.crudo()).toEqual(antes);
        }),
      );
    });

    describe('CP-326 · CA-01: altas simultáneas de la misma serie', () => {
      it('10 rondas de 2 altas a la vez: siempre un 201 y un 409, nunca otro error', async () => {
        const prog = await crearPrograma(db, 'QA SS-22 concurrencia');
        try {
          for (let i = 0; i < 10; i++) {
            const serie = `CONC-${i}`;
            const r = await Promise.allSettled([
              guardarDetector(
                db as unknown as Conexion,
                prog,
                valido({ serie }),
              ),
              guardarDetector(
                db as unknown as Conexion,
                prog,
                valido({ serie: ` ${serie.toLowerCase()} ` }),
              ),
            ]);
            const ok = r.filter((x) => x.status === 'fulfilled');
            const ko = r.filter(
              (x): x is PromiseRejectedResult => x.status === 'rejected',
            );
            expect(ok).toHaveLength(1);
            expect(ko).toHaveLength(1);
            expect(ko[0].reason).toBeInstanceOf(ConflictException);
          }
          const [{ n }] = filas<{ n: number }>(
            await db.execute(
              sql`SELECT count(*)::int n FROM gas_detectores WHERE programa_id = ${prog}`,
            ),
          );
          expect(n).toBe(10);
        } finally {
          await db.execute(
            sql`DELETE FROM gas_detectores WHERE programa_id = ${prog}`,
          );
          await db.execute(sql`DELETE FROM programas WHERE id = ${prog}`);
          const [{ q }] = filas<{ q: number }>(
            await db.execute(
              sql`SELECT count(*)::int q FROM programas WHERE id = ${prog}`,
            ),
          );
          expect(q).toBe(0);
        }
      });
    });
  },
);
