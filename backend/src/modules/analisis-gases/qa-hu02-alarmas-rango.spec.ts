/**
 * SIG-193 · HU-02-T04: validar los criterios de aceptación, flujos y errores
 * de HU-02 «Consultar alarmas por rango horario» (padre SIG-31).
 *
 * Los títulos empiezan con «SIG-193 CAn» y no nombran ningún CP del libro a
 * propósito: `qa-trazabilidad` firmaría el primero que encontrara.
 *
 * Nada es una copia: la jornada se siembra en una transacción que siempre se
 * deshace, `alarmasRango()` y `seguridad()` de producción responden como el
 * API, y el reparto en bloques, el tipo de alarma y la validación del rango
 * son el mismo código del frontend (`bloques-alarmas.ts`). Lo que solo existe
 * en JSX (columnas de la fila de alarma, «Sin alarmas») se comprueba leyendo
 * el fuente de `TablaHoras.tsx` y `AlarmasPorRango.tsx`; el clic en el
 * navegador no corre.
 *
 * Sin DATABASE_URL los casos con base quedan omitidos, no aprobados.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BadRequestException } from '@nestjs/common';
import * as dotenv from 'dotenv';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';
import { AnalisisDatosService } from './analisis-datos.service';
import {
  DURACIONES_BLOQUE_MIN,
  bloquesDeAlarmas,
  errorRango,
  resumenGases,
  tipoAlarma,
  ETIQUETA_TIPO_ALARMA,
} from '../../../../frontend/app/(espacios)/espacios/[codigo]/(app)/analisis-datos/bloques-alarmas';

dotenv.config({ quiet: true });

const hayBase = !!process.env.DATABASE_URL;
const describeBase = hayBase ? describe : describe.skip;
if (!hayBase)
  console.warn('Sin DATABASE_URL: HU-02 queda omitido, no aprobado.');

const DIR_FRONT = join(
  __dirname,
  '../../../../frontend/app/(espacios)/espacios/[codigo]/(app)/analisis-datos',
);
const fuente = (f: string) => readFileSync(join(DIR_FRONT, f), 'utf8');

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
const EQUIPO = 'QA-HU02-01';
const DIA = '2026-08-24';

class Deshacer<T> extends Error {
  constructor(readonly salida: T) {
    super('rollback de la jornada de prueba');
  }
}

async function enJornada<T>(
  gases: Array<{ umbrales: Umbrales; lecturas: Lectura[] }>,
  fn: (svc: AnalisisDatosService) => Promise<T>,
): Promise<T> {
  const codigo = `QA-HU02-${randomUUID().slice(0, 8)}`;
  try {
    await db.transaction(async (tx) => {
      const [programa] = (await tx.execute(sql`
        INSERT INTO programas (nombre, codigo) VALUES ('QA HU-02', ${codigo}) RETURNING id
      `)) as unknown as { id: string }[];
      const [importacion] = (await tx.execute(sql`
        INSERT INTO gas_importaciones (programa_id, nombre_archivo)
        VALUES (${programa.id}, 'qa-hu02.xlsx') RETURNING id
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
          ([
            t,
            v,
          ]) => sql`(${programa.id}, ${importacion.id}, ${u.gas}, ${EQUIPO},
               ${t}::timestamp, ${v}, ${u.unidad}, false, ${`qa${String(n++).padStart(6, '0')}`})`,
        ),
      );
      await tx.execute(sql`
        INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, fecha_local, valor, unidad, es_prueba, hash)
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

const iso = (ms: number) =>
  new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
const t0 = (hms: string) => Date.parse(`${DIA}T${hms}Z`);

function serieCada(
  inicio: string,
  n: number,
  pasoSeg: number,
  valor: number,
): Lectura[] {
  return Array.from(
    { length: n },
    (_, i): Lectura => [iso(t0(inicio) + i * pasoSeg * 1000), valor],
  );
}
/** Caída a `valor` en `hms`, dos lecturas fuera (10 s) y vuelta a 20.6 a los 20 s. */
const caidaO2 = (hms: string, valor: number): Lectura[] => [
  [iso(t0(hms)), valor],
  [iso(t0(hms) + 10_000), valor],
  [iso(t0(hms) + 20_000), 20.6],
];
const FONDO_O2 = serieCada('09:00:00', 37, 300, 20.9);
const hhmmss = (s: string) => s.slice(11);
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

const H2S_DOS_CRUCES: Lectura[] = [
  ...serieCada('09:00:00', 37, 300, 2),
  ['2026-08-24 10:12:00', 12],
  ['2026-08-24 10:12:20', 3],
  ['2026-08-24 10:40:00', 16.5],
  ['2026-08-24 10:40:20', 3],
];

describeBase(
  'SIG-193 CA1 · cada alarma del rango con gas, inicio y fin al segundo, duración, extremo y límite',
  () => {
    jest.setTimeout(60_000);

    it('cada alarma trae los datos y la tabla los pinta; el promedio queda como contexto', async () => {
      const r = await enJornada(
        [
          {
            umbrales: O2,
            lecturas: [...FONDO_O2, ...caidaO2('10:07:14', 19.4)],
          },
        ],
        (s) => rango(s, '10:00', '11:00'),
      );
      expect(r.alarmas).toHaveLength(1);
      const a = r.alarmas[0];
      expect(a.gas).toBe('O2');
      expect(a.inicio).toBe(`${DIA}T10:07:14`);
      expect(a.fin).toBe(`${DIA}T10:07:34`);
      expect(a.inicio).toMatch(/T\d{2}:\d{2}:\d{2}$/);
      expect(a.duracionSeg).toBe(20);
      expect(a.pico).toBe(19.4);
      expect(a.umbral).toBe(19.5);

      const tabla = fuente('TablaHoras.tsx');
      for (const rotulo of [
        'Gas',
        'Nivel',
        'Inicio – fin',
        'Duración',
        'Valor extremo',
        'Límite violado',
      ])
        expect(tabla).toContain(`>${rotulo}</span>`);
      expect(tabla).toMatch(/horaConSegundos\(a\.inicio\)/);
      expect(tabla).toContain(
        'El promedio ya no es el dato principal (HU-02 CA1)',
      );
    });
  },
);

describeBase(
  'SIG-193 CA2 · una alarma es un tramo continuo fuera del límite',
  () => {
    jest.setTimeout(60_000);

    it('lecturas fuera sin interrupción son una sola alarma, con inicio y fin de ese tramo', async () => {
      const lecturas: Lectura[] = [
        ...FONDO_O2,
        ...serieCada('10:10:00', 6, 10, 19.2),
        ['2026-08-24 10:11:00', 20.7],
      ];
      const r = await enJornada([{ umbrales: O2, lecturas }], (s) =>
        rango(s, '10:00', '11:00'),
      );
      expect(r.alarmas).toHaveLength(1);
      expect(hhmmss(r.alarmas[0].inicio)).toBe('10:10:00');
      expect(hhmmss(r.alarmas[0].fin)).toBe('10:11:00');
      expect(r.alarmas[0].lecturas).toBe(6);
    });

    it('vuelve a rango con una sola lectura y sale de nuevo: son dos alarmas', async () => {
      const lecturas: Lectura[] = [
        ...FONDO_O2,
        ...serieCada('10:10:00', 3, 10, 19.2),
        ['2026-08-24 10:10:30', 20.7],
        ...serieCada('10:10:40', 3, 10, 19.1),
        ['2026-08-24 10:11:10', 20.7],
      ];
      const r = await enJornada([{ umbrales: O2, lecturas }], (s) =>
        rango(s, '10:00', '11:00'),
      );
      expect(r.alarmas.map((a) => hhmmss(a.inicio))).toEqual([
        '10:10:00',
        '10:10:40',
      ]);
      expect(r.alarmas.map((a) => a.pico)).toEqual([19.2, 19.1]);
    });

    it('una lectura por encima del límite inferior (19.6) no es alarma de O₂', async () => {
      const r = await enJornada(
        [
          {
            umbrales: O2,
            lecturas: [...FONDO_O2, ...caidaO2('10:10:00', 19.6)],
          },
        ],
        (s) => rango(s, '10:00', '11:00'),
      );
      expect(r.alarmas).toHaveLength(0);
    });
  },
);

describeBase(
  'SIG-193 CA3 · ejemplo: O₂ bajo 19.5 tres veces entre 10:00 y 11:00 → tres filas en esa hora',
  () => {
    jest.setTimeout(60_000);

    it('tres filas en el bloque de las 10:00 y ninguna en las horas vecinas', async () => {
      const lecturas = [
        ...FONDO_O2,
        ...caidaO2('10:07:14', 19.4),
        ...caidaO2('10:31:02', 19.1),
        ...caidaO2('10:52:40', 19.0),
      ];
      const r = await enJornada([{ umbrales: O2, lecturas }], (s) =>
        rango(s, '09:00', '12:00'),
      );
      const bloques = bloquesDeAlarmas(
        `${DIA}T09:00:00`,
        `${DIA}T12:00:00`,
        60,
        r.alarmas,
      );
      expect(bloques.map((b) => b.alarmas.length)).toEqual([0, 3, 0]);
      expect(bloques[1].alarmas.map((a) => hhmmss(a.inicio))).toEqual([
        '10:07:14',
        '10:31:02',
        '10:52:40',
      ]);
    });
  },
);

describe('SIG-193 CA4 · el rango es editable: bloque de 15, 30, 60 min o personalizado, e inicio y fin', () => {
  const alarmas = [
    { inicio: `${DIA}T10:05:00`, fin: `${DIA}T10:05:20` },
    { inicio: `${DIA}T10:20:00`, fin: `${DIA}T10:20:20` },
    { inicio: `${DIA}T10:50:00`, fin: `${DIA}T10:50:20` },
  ] as never[];

  it('el selector ofrece 15, 30 y 60 min y «Personalizado», con inicio y fin editables', () => {
    expect([...DURACIONES_BLOQUE_MIN]).toEqual([15, 30, 60]);
    const ctl = fuente('AlarmasPorRango.tsx');
    expect(ctl).toContain('value="personalizada"');
    expect(ctl).toMatch(/type="datetime-local"[\s\S]*?setDesdeTxt/);
    expect(ctl).toMatch(/type="datetime-local"[\s\S]*?setHastaTxt/);
  });

  it.each([
    [15, 4, [1, 1, 0, 1]],
    [30, 2, [2, 1]],
    [60, 1, [3]],
    [20, 3, [1, 1, 1]],
  ])(
    'bloques de %i min en 10:00–11:00 → %i bloques con %j alarmas',
    (min, n, conteo) => {
      const b = bloquesDeAlarmas(
        `${DIA}T10:00:00`,
        `${DIA}T11:00:00`,
        min,
        alarmas,
      );
      expect(b).toHaveLength(n);
      expect(b.map((x) => x.alarmas.length)).toEqual(conteo);
    },
  );

  it('un bloque personalizado de 20 min en un rango de 50 min corta el último en el fin del rango', () => {
    const b = bloquesDeAlarmas(`${DIA}T10:00:00`, `${DIA}T10:50:00`, 20, []);
    expect(b.map((x) => x.fin.slice(11, 16))).toEqual([
      '10:20',
      '10:40',
      '10:50',
    ]);
  });

  it.each([
    ['sin inicio', null, `${DIA}T11:00:00`, 60, /inicio y de fin/],
    [
      'fin antes del inicio',
      `${DIA}T11:00:00`,
      `${DIA}T10:00:00`,
      60,
      /posterior/,
    ],
    [
      'fin igual al inicio',
      `${DIA}T10:00:00`,
      `${DIA}T10:00:00`,
      60,
      /posterior/,
    ],
    [
      'más de 31 días',
      '2026-08-01T00:00:00',
      '2026-09-02T00:00:00',
      60,
      /31 días/,
    ],
    [
      'inicio con segundos',
      `${DIA}T10:00:30`,
      `${DIA}T11:00:00`,
      60,
      /múltiplos/,
    ],
    [
      'bloque de 7 min con malla de 5',
      `${DIA}T10:00:00`,
      `${DIA}T11:00:00`,
      7,
      /bloque debe ser/,
    ],
    [
      'bloque de 0 min',
      `${DIA}T10:00:00`,
      `${DIA}T11:00:00`,
      0,
      /bloque debe ser/,
    ],
    [
      'más de 200 filas',
      `${DIA}T00:00:00`,
      '2026-08-30T00:00:00',
      15,
      /más de 200 filas/,
    ],
  ])('rango inválido (%s) → mensaje, sin consulta', (_n, d, h, b, msg) => {
    expect(errorRango(d, h, b, 5)).toMatch(msg);
  });

  it('un rango válido no da error', () => {
    expect(errorRango(`${DIA}T10:00:00`, `${DIA}T11:00:00`, 30, 5)).toBeNull();
  });
});

describeBase('SIG-193 CA4 · el API rechaza rangos inválidos', () => {
  jest.setTimeout(60_000);

  it.each([
    ['sin hora', `${DIA}`, `${DIA}T11:00`],
    ['con el fin antes del inicio', `${DIA}T11:00`, `${DIA}T10:00`],
    ['con el fin igual al inicio', `${DIA}T10:00`, `${DIA}T10:00`],
    ['de más de 31 días', '2026-08-01T00:00', '2026-09-02T00:00'],
    ['con una fecha que no existe', '2026-02-30T10:00', '2026-02-30T11:00'],
    ['con las 24:00', `${DIA}T23:00`, `${DIA}T24:00`],
    ['con el minuto 75', `${DIA}T10:75`, `${DIA}T11:00`],
  ])('rango %s → 400', async (_n, desde, hasta) => {
    await enJornada([{ umbrales: O2, lecturas: FONDO_O2 }], async (svc) => {
      await expect(
        svc.alarmasRango({ equipo: EQUIPO, desde, hasta }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  it('sin equipo → 400', async () => {
    await enJornada([{ umbrales: O2, lecturas: FONDO_O2 }], async (svc) => {
      await expect(
        svc.alarmasRango({
          equipo: '  ',
          desde: `${DIA}T10:00`,
          hasta: `${DIA}T11:00`,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});

describeBase('SIG-193 CA5 · contador por bloque y «Sin alarmas»', () => {
  jest.setTimeout(60_000);

  it('un bloque con alarmas las cuenta por gas; uno sin ninguna queda en cero y la pantalla dice «Sin alarmas»', async () => {
    const r = await enJornada(
      [
        { umbrales: O2, lecturas: [...FONDO_O2, ...caidaO2('10:20:00', 19.3)] },
        { umbrales: H2S, lecturas: H2S_DOS_CRUCES },
      ],
      (s) => rango(s, '10:00', '12:00'),
    );
    const [b10, b11] = bloquesDeAlarmas(
      `${DIA}T10:00:00`,
      `${DIA}T12:00:00`,
      60,
      r.alarmas,
    );
    expect(b10.alarmas).toHaveLength(3);
    expect(resumenGases(b10.alarmas)).toBe('H₂S 2 · O₂ 1');
    expect(b11.alarmas).toHaveLength(0);
    expect(fuente('AlarmasPorRango.tsx')).toContain('Sin alarmas');
  });

  it('una alarma cuenta una sola vez, en el bloque en que empezó; en el siguiente va «en curso»', async () => {
    const r = await enJornada(
      [{ umbrales: O2, lecturas: [...FONDO_O2, ...caidaO2('10:59:50', 19.2)] }],
      (s) => rango(s, '10:00', '12:00'),
    );
    const [b10, b11] = bloquesDeAlarmas(
      `${DIA}T10:00:00`,
      `${DIA}T12:00:00`,
      60,
      r.alarmas,
    );
    expect(b10.alarmas).toHaveLength(1);
    expect(b11.alarmas).toHaveLength(0);
    expect(b11.enCurso).toHaveLength(1);
  });

  it('una alarma a las 11:00:00 en punto es del bloque de las 11:00, no del de las 10:00', async () => {
    const r = await enJornada(
      [{ umbrales: O2, lecturas: [...FONDO_O2, ...caidaO2('11:00:00', 19.2)] }],
      (s) => rango(s, '10:00', '12:00'),
    );
    const [b10, b11] = bloquesDeAlarmas(
      `${DIA}T10:00:00`,
      `${DIA}T12:00:00`,
      60,
      r.alarmas,
    );
    expect([b10.alarmas.length, b11.alarmas.length]).toEqual([0, 1]);
  });
});

describeBase(
  'SIG-193 CA6 · se distinguen límite bajo, límite alto y evacuación',
  () => {
    jest.setTimeout(60_000);

    it('O₂ bajo → Límite bajo; H₂S 12 → Límite alto; H₂S 16.5 → Evacuación', async () => {
      const r = await enJornada(
        [
          {
            umbrales: O2,
            lecturas: [...FONDO_O2, ...caidaO2('10:20:00', 19.3)],
          },
          { umbrales: H2S, lecturas: H2S_DOS_CRUCES },
        ],
        (s) => rango(s, '10:00', '11:00'),
      );
      expect(
        r.alarmas.map((a) => [a.gas, ETIQUETA_TIPO_ALARMA[tipoAlarma(a)]]),
      ).toEqual([
        ['H2S', 'Límite alto'],
        ['O2', 'Límite bajo'],
        ['H2S', 'Evacuación'],
      ]);
      expect(r.alarmas.map((a) => a.umbral)).toEqual([10, 19.5, 15]);
      expect(r.alarmas.map((a) => a.pico)).toEqual([12, 19.3, 16.5]);
    });

    it('el valor extremo del O₂ es el mínimo del tramo, con su hora', async () => {
      const o2: Lectura[] = [
        ...FONDO_O2,
        ['2026-08-24 10:10:00', 19.4],
        ['2026-08-24 10:10:10', 18.8],
        ['2026-08-24 10:10:20', 19.2],
        ['2026-08-24 10:10:30', 20.6],
      ];
      const r = await enJornada([{ umbrales: O2, lecturas: o2 }], (s) =>
        rango(s, '10:00', '11:00'),
      );
      expect(r.alarmas[0].pico).toBe(18.8);
      expect(r.alarmas[0].picoEn).toBe(`${DIA}T10:10:10`);
    });
  },
);

describeBase(
  'SIG-193 CA7 · reutiliza la detección de episodios (EpisodioAlarma), no recalcula',
  () => {
    jest.setTimeout(60_000);

    it('las alarmas del rango son idénticas a las del Registro de la jornada del mismo día', async () => {
      const [porRango, jornada] = await enJornada(
        [
          {
            umbrales: O2,
            lecturas: [
              ...FONDO_O2,
              ...caidaO2('10:07:14', 19.4),
              ...caidaO2('11:31:02', 19.1),
            ],
          },
          { umbrales: H2S, lecturas: H2S_DOS_CRUCES },
        ],
        async (svc) =>
          [
            await svc.alarmasRango({
              equipo: EQUIPO,
              desde: `${DIA}T00:00`,
              hasta: `${DIA}T23:59`,
            }),
            await svc.seguridad({ equipo: EQUIPO, desde: DIA, hasta: DIA }),
          ] as const,
      );
      expect(porRango.alarmas).toHaveLength(4);
      const norm = (
        l: Array<{
          gas: string;
          nivel: string;
          sentido: string;
          inicio: string;
          fin: string;
          pico: number;
          duracionSeg: number;
        }>,
      ) =>
        l
          .map((a) =>
            [
              a.gas,
              a.nivel,
              a.sentido,
              a.inicio,
              a.fin,
              a.pico,
              a.duracionSeg,
            ].join('|'),
          )
          .sort();
      expect(norm(porRango.alarmas)).toEqual(norm(jornada[0].alarmas));
    });

    it('el código no detecta por su cuenta: alarmasRango pasa por sqlAlarmas y el frontend solo reparte', () => {
      const svc = readFileSync(
        join(__dirname, 'jornadas', 'analisis-datos-jornada.ts'),
        'utf8',
      );
      const ini = svc.indexOf('async alarmasRango(');
      const cuerpo = svc.slice(
        ini,
        svc.indexOf('private async episodiosAlarma('),
      );
      expect(cuerpo).toContain('this.episodiosAlarma(');
      expect(svc.slice(svc.indexOf('private async episodiosAlarma('))).toMatch(
        /sqlAlarmas\(filtro\)/,
      );
      expect(cuerpo).not.toMatch(/LAG\(|OVER \(/);
      expect(fuente('bloques-alarmas.ts')).not.toMatch(
        /limiteInferior\s*[<>]\s*[a-z]|a\.pico\s*[<>]/,
      );
    });
  },
);

describe('SIG-193 CA8 · validación del stakeholder sobre un archivo real', () => {
  it.todo(
    'Pendiente de negocio: el higienista / el PO validan el resultado con un export real (no se automatiza)',
  );
});
