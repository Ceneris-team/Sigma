/**
 * SIG-190 (HU-02-T01): la consulta de alarmas por rango horario.
 *
 * Verificación de desarrollo, no ejecución QA: los títulos no nombran ningún
 * caso del libro a propósito (`qa-trazabilidad` firmaría el primero que
 * encontrara). Los casos de HU-02 se registran en SIG-193.
 *
 * Igual que `qa-cp-jornada.spec.ts`, la jornada se siembra de verdad dentro de
 * una transacción que siempre se deshace y se ejecuta `alarmasRango()` tal
 * cual: lo que se quiere ver es el recorte al rango sobre los episodios de
 * `sqlAlarmas`, no una copia de la consulta.
 *
 * Sin DATABASE_URL los casos quedan omitidos.
 */
import { randomUUID } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import * as dotenv from 'dotenv';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';
import { AnalisisDatosService } from './analisis-datos.service';

dotenv.config({ quiet: true });

const hayBase = !!process.env.DATABASE_URL;
const describeBase = hayBase ? describe : describe.skip;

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

interface Umbrales {
  gas: string;
  unidad: string;
  limiteInferior: number | null;
  limiteSuperior: number | null;
  evacuacion: number | null;
}

const O2: Umbrales = {
  gas: 'O2',
  unidad: '%vol',
  limiteInferior: 19.5,
  limiteSuperior: 23.5,
  evacuacion: null,
};
const H2S: Umbrales = {
  gas: 'H2S',
  unidad: 'ppm',
  limiteInferior: null,
  limiteSuperior: 10,
  evacuacion: 15,
};

const EQUIPO = 'DEV-DETECTOR-01';
const DIA = '2026-08-24';

class Deshacer<T> extends Error {
  constructor(readonly salida: T) {
    super('rollback de la jornada de prueba');
  }
}

/** Siembra los gases, corre `fn` con el servicio de producción y lo deshace todo. */
async function enJornada<T>(
  gases: Array<{ umbrales: Umbrales; lecturas: Lectura[] }>,
  fn: (
    svc: AnalisisDatosService,
    tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  ) => Promise<T>,
): Promise<T> {
  const codigo = `DEV-ALR-${randomUUID().slice(0, 8)}`;
  try {
    await db.transaction(async (tx) => {
      const [programa] = (await tx.execute(sql`
        INSERT INTO programas (nombre, codigo) VALUES ('Dev alarmas por rango', ${codigo})
        RETURNING id
      `)) as unknown as { id: string }[];
      const [importacion] = (await tx.execute(sql`
        INSERT INTO gas_importaciones (programa_id, nombre_archivo)
        VALUES (${programa.id}, 'dev-alarmas-rango.xlsx')
        RETURNING id
      `)) as unknown as { id: string }[];
      for (const { umbrales: u } of gases) {
        await tx.execute(sql`
          INSERT INTO gas_umbrales (programa_id, gas, unidad, limite_inferior, limite_superior, evacuacion)
          VALUES (${programa.id}, ${u.gas}, ${u.unidad}, ${u.limiteInferior}, ${u.limiteSuperior}, ${u.evacuacion})
        `);
      }
      let n = 0;
      const filas = gases.flatMap(({ umbrales: u, lecturas }) =>
        lecturas.map(
          ([t, v]) =>
            sql`(${programa.id}, ${importacion.id}, ${u.gas}, ${EQUIPO},
               ${t}::timestamp, ${v}, ${u.unidad}, false,
               ${`dev${String(n++).padStart(6, '0')}`})`,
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
      throw new Deshacer(await fn(svc, tx));
    });
  } catch (e) {
    if (e instanceof Deshacer) return e.salida as T;
    throw e;
  }
  throw new Error('la transacción hizo COMMIT: no debería llegar aquí');
}

/** `n` lecturas desde `inicio` (`HH:mm:ss` del día), cada `pasoSeg`, con el mismo valor. */
function serieCada(
  inicio: string,
  n: number,
  pasoSeg: number,
  valor: number,
): Lectura[] {
  const t0 = Date.parse(`${DIA}T${inicio}Z`);
  return Array.from(
    { length: n },
    (_, i): Lectura => [
      new Date(t0 + i * pasoSeg * 1000)
        .toISOString()
        .slice(0, 19)
        .replace('T', ' '),
      valor,
    ],
  );
}

/** Una caída de O₂ a `valor` en `hhmmss` que vuelve a 20.6 a los 20 s. */
const caidaO2 = (hhmmss: string, valor: number): Lectura[] => {
  const t = Date.parse(`${DIA}T${hhmmss}Z`);
  const iso = (ms: number) =>
    new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
  return [
    [iso(t), valor],
    [iso(t + 10_000), valor],
    [iso(t + 20_000), 20.6],
  ];
};

const hhmmss = (iso: string) => iso.slice(11);

const rango = (
  svc: AnalisisDatosService,
  desde: string,
  hasta: string,
  gas?: string,
) =>
  svc.alarmasRango({
    equipo: EQUIPO,
    desde: `${DIA}T${desde}`,
    hasta: `${DIA}T${hasta}`,
    gas,
  });

/** O₂ estable cada 5 min de 09:00 a 12:00, como el envío en reposo del detector. */
const FONDO_O2 = serieCada('09:00:00', 37, 300, 20.9);

describeBase('SIG-190 · alarmas por rango horario', () => {
  jest.setTimeout(60_000);

  it('tres caídas de O₂ entre las 10:00 y las 11:00 son tres filas en esa hora', async () => {
    const r = await enJornada(
      [
        {
          umbrales: O2,
          lecturas: [
            ...FONDO_O2,
            ...caidaO2('10:07:14', 19.4),
            ...caidaO2('10:31:02', 19.1),
            ...caidaO2('10:52:40', 19.5),
          ],
        },
      ],
      (svc) => rango(svc, '10:00', '11:00'),
    );

    expect(r.desde).toBe(`${DIA}T10:00:00`);
    expect(r.hasta).toBe(`${DIA}T11:00:00`);
    expect(r.truncado).toBe(false);
    expect(
      r.alarmas.map((a) => `${hhmmss(a.inicio)}→${hhmmss(a.fin)}`),
    ).toEqual(['10:07:14→10:07:34', '10:31:02→10:31:22', '10:52:40→10:53:00']);
    for (const a of r.alarmas) {
      expect(a.gas).toBe('O2');
      expect(a.nivel).toBe('baja');
      expect(a.sentido).toBe('bajo');
      expect(a.umbral).toBe(19.5);
      expect(a.duracionSeg).toBe(20);
      expect(a.cierre).toBe('medido');
    }
    // El valor extremo es el mínimo, porque el O₂ se sale por deficiencia.
    expect(r.alarmas.map((a) => a.pico)).toEqual([19.4, 19.1, 19.5]);
    expect(r.limites).toEqual([
      expect.objectContaining({
        gas: 'O2',
        limiteInferior: 19.5,
        limiteSuperior: 23.5,
        evacuacion: null,
      }),
    ]);
  });

  it('una hora sin cruces devuelve la lista vacía, con los límites del gas', async () => {
    const r = await enJornada(
      [{ umbrales: O2, lecturas: [...FONDO_O2, ...caidaO2('10:07:14', 19.4)] }],
      (svc) => rango(svc, '11:00', '12:00'),
    );
    expect(r.alarmas).toEqual([]);
    expect(r.limites.map((l) => l.gas)).toEqual(['O2']);
  });

  it('una alarma que cruza el borde sale en los dos bloques con sus horas reales', async () => {
    const lecturas = [...FONDO_O2, ...caidaO2('10:59:50', 19.2)];
    const [antes, despues] = await enJornada(
      [{ umbrales: O2, lecturas }],
      async (svc) => [
        await rango(svc, '10:00', '11:00'),
        await rango(svc, '11:00', '12:00'),
      ],
    );
    for (const r of [antes, despues]) {
      expect(r.alarmas).toHaveLength(1);
      expect(hhmmss(r.alarmas[0].inicio)).toBe('10:59:50');
      expect(hhmmss(r.alarmas[0].fin)).toBe('11:00:10');
    }
  });

  it('el fin del bloque no se incluye: una alarma que empieza a las 11:00:00 es del bloque siguiente', async () => {
    const lecturas = [...FONDO_O2, ...caidaO2('11:00:00', 19.2)];
    const [antes, despues] = await enJornada(
      [{ umbrales: O2, lecturas }],
      async (svc) => [
        await rango(svc, '10:00', '11:00'),
        await rango(svc, '11:00', '12:00'),
      ],
    );
    expect(antes.alarmas).toHaveLength(0);
    expect(despues.alarmas).toHaveLength(1);
  });

  it('una alarma que ya había vuelto justo al empezar el bloque no entra', async () => {
    // 09:59:40 → vuelta a las 10:00:00.
    const lecturas = [
      ...FONDO_O2.filter(([t]) => !t.endsWith('10:00:00')),
      ...caidaO2('09:59:40', 19.2),
    ];
    const r = await enJornada([{ umbrales: O2, lecturas }], (svc) =>
      rango(svc, '10:00', '11:00'),
    );
    expect(r.alarmas).toHaveLength(0);
  });

  it('distingue el límite alto del nivel de evacuación, y filtra por gas', async () => {
    const h2s: Lectura[] = [
      ...serieCada('09:00:00', 37, 300, 2),
      ['2026-08-24 10:12:00', 12],
      ['2026-08-24 10:12:20', 3],
      ['2026-08-24 10:40:00', 16.5],
      ['2026-08-24 10:40:20', 3],
    ];
    const [todos, soloH2S] = await enJornada(
      [
        { umbrales: O2, lecturas: [...FONDO_O2, ...caidaO2('10:20:00', 19.3)] },
        { umbrales: H2S, lecturas: h2s },
      ],
      async (svc) => [
        await rango(svc, '10:00', '11:00'),
        await rango(svc, '10:00', '11:00', 'h2s'),
      ],
    );

    expect(
      todos.alarmas.map((a) => [a.gas, a.nivel, a.sentido, a.umbral]),
    ).toEqual([
      ['H2S', 'baja', 'sobre', 10],
      ['O2', 'baja', 'bajo', 19.5],
      ['H2S', 'alta', 'sobre', 15],
    ]);
    expect(todos.limites.map((l) => l.gas)).toEqual(['H2S', 'O2']);

    expect(soloH2S.alarmas.every((a) => a.gas === 'H2S')).toBe(true);
    expect(soloH2S.alarmas).toHaveLength(2);
    expect(soloH2S.limites).toEqual([
      expect.objectContaining({
        gas: 'H2S',
        limiteSuperior: 10,
        evacuacion: 15,
      }),
    ]);
  });

  it('SIG-798 · crea, modifica y consulta la misma nota en rango y jornada', async () => {
    await enJornada(
      [{ umbrales: O2, lecturas: [...FONDO_O2, ...caidaO2('10:07:14', 19.4)] }],
      async (svc) => {
        const clave = {
          equipo: EQUIPO,
          gas: 'O2',
          nivel: 'baja',
          sentido: 'bajo',
          inicio: `${DIA}T10:07:14`,
        } as const;
        await svc.guardarJustificacionAlarma(
          { ...clave, texto: 'Nota inicial' },
          null,
        );
        const primera = await rango(svc, '10:00', '11:00');
        expect(primera.alarmas[0].justificacion).toBe('Nota inicial');

        await svc.guardarJustificacionAlarma(
          { ...clave, texto: 'Nota corregida' },
          null,
        );
        const segunda = await rango(svc, '10:00', '11:00');
        expect(segunda.alarmas).toHaveLength(1);
        expect(segunda.alarmas[0].justificacion).toBe('Nota corregida');
        const [jornada] = await svc.seguridad({
          equipo: EQUIPO,
          desde: DIA,
          hasta: DIA,
        });
        expect(jornada.alarmas[0].justificacion).toBe('Nota corregida');
      },
    );
  });

  it('SIG-798 · rechaza fechas imposibles y claves que no identifican un comienzo real', async () => {
    await enJornada(
      [
        {
          umbrales: O2,
          lecturas: [
            ['2026-08-23 23:59:55', 19.4],
            [`${DIA} 00:00:05`, 19.3],
            [`${DIA} 00:00:15`, 20.9],
          ],
        },
      ],
      async (svc, tx) => {
        const clave = {
          equipo: EQUIPO,
          gas: 'O2',
          nivel: 'baja',
          sentido: 'bajo',
          inicio: '2026-08-23T23:59:55',
          texto: 'Nota',
        } as const;
        for (const invalida of [
          { inicio: '2026-02-30T00:00:00' },
          { inicio: `${DIA}T00:00:05` },
          { inicio: `${DIA}T00:00:15` },
          { equipo: 'OTRO-EQUIPO' },
          { gas: 'CO' },
          { nivel: 'alta' },
          { sentido: 'sobre' },
        ] as const) {
          await expect(
            svc.guardarJustificacionAlarma({ ...clave, ...invalida }, null),
          ).rejects.toBeInstanceOf(BadRequestException);
        }
        const [jornada] = await svc.seguridad({
          equipo: EQUIPO,
          desde: DIA,
          hasta: DIA,
        });
        expect(jornada.alarmas).toEqual([]);
        const [fila] = await tx.execute<{ notas: number }>(sql`
          SELECT count(*)::int AS notas FROM gas_alarma_justificaciones
          WHERE programa_id = ${await svc.programaId()}
        `);
        expect(fila.notas).toBe(0);
        await expect(
          svc.guardarJustificacionAlarma(clave, null),
        ).resolves.toMatchObject({
          texto: 'Nota',
        });
      },
    );
  });

  it('SIG-798 · conserva una nota histórica al rechazar su edición y permite retirarla', async () => {
    await enJornada(
      [{ umbrales: O2, lecturas: [...FONDO_O2, ...caidaO2('10:07:14', 19.4)] }],
      async (svc, tx) => {
        const programaId = await svc.programaId();
        const clave = {
          equipo: EQUIPO,
          gas: 'O2',
          nivel: 'baja',
          sentido: 'bajo',
          inicio: `${DIA}T10:07:14`,
        } as const;
        await svc.guardarJustificacionAlarma(
          { ...clave, texto: 'Nota original' },
          null,
        );
        await tx.execute(
          sql`UPDATE gas_umbrales SET limite_inferior = 19 WHERE programa_id = ${programaId}`,
        );
        await expect(
          svc.guardarJustificacionAlarma(
            { ...clave, texto: 'Edición inválida' },
            null,
          ),
        ).rejects.toBeInstanceOf(BadRequestException);
        const notas = () =>
          tx.execute<{ texto: string }>(sql`
          SELECT texto FROM gas_alarma_justificaciones WHERE programa_id = ${programaId}
        `);
        expect(await notas()).toEqual([{ texto: 'Nota original' }]);
        await expect(
          svc.guardarJustificacionAlarma({ ...clave, texto: '' }, null),
        ).resolves.toMatchObject({ texto: null });
        expect(await notas()).toEqual([]);
      },
    );
  });

  it.each([
    ['sin hora', `${DIA}`, `${DIA}T11:00`],
    ['con el fin antes del inicio', `${DIA}T11:00`, `${DIA}T10:00`],
    ['con el fin igual al inicio', `${DIA}T10:00`, `${DIA}T10:00`],
    ['de más de 31 días', '2026-08-01T00:00', '2026-09-02T00:00'],
  ])('rechaza un rango %s', async (_, desde, hasta) => {
    await enJornada([{ umbrales: O2, lecturas: FONDO_O2 }], async (svc) => {
      await expect(
        svc.alarmasRango({ equipo: EQUIPO, desde, hasta }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
