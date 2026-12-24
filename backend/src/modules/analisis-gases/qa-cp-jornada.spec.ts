/**
 * Ejecución QA de los casos del libro `QA_Casos_de_Prueba_y_RTM.xlsx` que
 * necesitan una jornada viva en la base (Jorge Luis Sacayco Rojas,
 * 2026-09-29): CP-015 el mínimo y la alarma corta de O₂, CP-016 dos cruces
 * cercanos, CP-017 dos cruces lejanos, CP-019 la procedencia de un umbral
 * editado, CP-032 la duración real del episodio, CP-037 la malla continua
 * del gráfico y CP-038 el resumen por gas de la jornada.
 *
 * A diferencia de `qa-cp-exposicion.spec.ts`, aquí no basta con una lista de
 * `VALUES`: `sqlAlarmas` lee `gas_lecturas` y la cruza con `gas_umbrales`, y el
 * cierre del episodio sale de una consulta lateral sobre la misma tabla. Darle
 * una fuente inventada obligaría a reescribir la consulta, y entonces lo que se
 * probaría sería la copia. CP-019, CP-037 y CP-038 van por el mismo camino:
 * lo que decide si un valor sigue siendo citable es `guardarUmbral`, lo que
 * el gráfico dibuja sale de `serie()` y el resumen de la jornada de
 * `estadoGases()`. Se ejecutan esos métodos, no una versión de laboratorio
 * de sus reglas.
 *
 * Así que la jornada se siembra de verdad y se ejecuta la consulta de
 * producción tal cual. Todo ocurre dentro de una transacción que SIEMPRE se
 * deshace: al terminar cada caso no queda ni el programa ni una lectura. Nada
 * de lo que se escribe aquí sobrevive al test, ni siquiera cuando falla.
 *
 * Sin DATABASE_URL los siete casos quedan omitidos, no aprobados.
 */
import { randomUUID } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import * as dotenv from 'dotenv';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql, type SQL } from 'drizzle-orm';
import { programaContextoStorage } from '../../common/programa-contexto';
import {
  AnalisisDatosService,
  sqlAlarmas,
  cteIntervalos,
  CADENCIA_MIN,
  CORTE_ALARMA_MIN,
  MAX_SALTO_CIERRE_SEG,
  type BloqueMalla,
  type EstadoGas,
  type FilaAlarma,
  type GuardarUmbralInput,
} from './analisis-datos.service';

dotenv.config();

const hayBase = !!process.env.DATABASE_URL;
const describeBase = hayBase ? describe : describe.skip;
if (!hayBase) {
  console.warn(
    'Sin DATABASE_URL: CP-015, CP-016, CP-017, CP-019, CP-032, CP-037 y CP-038 ' +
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
// Siembra: una jornada de mentira dentro de una transacción que se deshace.

/**
 * Una lectura de la jornada sembrada: instante local, valor y —solo cuando
 * hace falta— la marca de gas patrón del bump test.
 */
type Lectura = [string, number] | [string, number, true];

/** Gas patrón soplado al sensor en la prueba de respuesta, no atmósfera. */
const bump = (t: string, v: number): Lectura => [t, v, true];

/** El umbral del gas, tal como lo tendría `gas_umbrales` para el programa. */
interface Umbrales {
  gas: string;
  unidad: string;
  limiteInferior: number | null;
  limiteSuperior: number | null;
  evacuacion: number | null;
  stel: number | null;
  twa: number | null;
}

/**
 * La etiqueta de procedencia que lleva un umbral sembrado del estándar. Es
 * exactamente la que `UMBRALES_REFERENCIA` pone en `fuenteNorma`, y la que
 * CP-019 espera ver desaparecer.
 */
let usuarioId: string;

const NORMA_CV = 'SSOst0026 6.1.5.A';

/** Los valores de SSOst0026 §6.1.5.A que usan estos casos. */
const O2_NORMA: Umbrales = {
  gas: 'O2',
  unidad: '%vol',
  limiteInferior: 19.5,
  limiteSuperior: 23.5,
  evacuacion: null,
  stel: null,
  twa: null,
};
const H2S_NORMA: Umbrales = {
  gas: 'H2S',
  unidad: 'ppm',
  limiteInferior: null,
  limiteSuperior: 10,
  evacuacion: 15,
  stel: 15,
  twa: 10,
};
const CO_NORMA: Umbrales = {
  gas: 'CO',
  unidad: 'ppm',
  limiteInferior: null,
  limiteSuperior: 25,
  evacuacion: 50,
  stel: null,
  twa: 25,
};

const EQUIPO = 'QA-DETECTOR-01';

/**
 * Señal de que el caso terminó y la transacción tiene que deshacerse. No es un
 * fallo: es la única forma de que `db.transaction` haga ROLLBACK en lugar de
 * COMMIT. Lleva dentro lo que devolvió el caso.
 */
class Deshacer<T> extends Error {
  constructor(readonly salida: T) {
    super('rollback de la jornada de QA');
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Un gas sembrado: su fila de `gas_umbrales` y sus lecturas. */
interface GasSembrado {
  umbrales: Umbrales;
  lecturas: Lectura[];
}

/**
 * Siembra la jornada, corre `fn` contra ella y lo deshace todo. `fn` recibe la
 * transacción, el filtro que usa la pantalla —idéntico al de `analisis()`: un
 * programa, un equipo y fuera el gas patrón del bump test— y el programa,
 * para los casos que actúan sobre la configuración y no sobre las lecturas.
 *
 * Admite varios gases porque el resumen de la jornada (CP-038) solo significa
 * algo cuando hay más de uno: lo que verifica es justamente que no se mezclen.
 */
async function enJornadaCon<T>(
  gases: GasSembrado[],
  fn: (tx: Tx, filtro: SQL, programaId: string) => Promise<T>,
): Promise<T> {
  const codigo = `QA-GAS-${randomUUID().slice(0, 8)}`;
  try {
    await db.transaction(async (tx) => {
      const [programa] = (await tx.execute(sql`
        INSERT INTO programas (nombre, codigo) VALUES ('QA alarmas', ${codigo})
        RETURNING id
      `)) as unknown as { id: string }[];
      const programaId = programa.id;
      // SS-12 / DEF-37: autor real, creado y revertido con la fixture.
      const [rolActor] = await tx.execute(
        sql`INSERT INTO roles(nombre, etiqueta) VALUES (${`ss12_${randomUUID().slice(0, 8)}`}, 'Actor SS-12') RETURNING id`,
      );
      const [actor] = await tx.execute(
        sql`INSERT INTO usuarios(rol_id, programa_id, nombres, apellidos, email, password_hash) VALUES (${rolActor.id}, ${programaId}, 'Actor', 'SS12', ${`ss12-${randomUUID()}@sigma.test`}, 'inutilizable-prueba') RETURNING id`,
      );
      usuarioId = actor.id as string;

      const [importacion] = (await tx.execute(sql`
        INSERT INTO gas_importaciones (programa_id, nombre_archivo)
        VALUES (${programaId}, 'qa-alarmas.xlsx')
        RETURNING id
      `)) as unknown as { id: string }[];

      // Se siembra con la cita puesta, como lo hace el arranque del módulo:
      // sin ella, CP-019 no tendría nada que perder.
      for (const { umbrales: u } of gases) {
        await tx.execute(sql`
          INSERT INTO gas_umbrales (programa_id, gas, unidad, limite_inferior, limite_superior,
                                    evacuacion, stel, twa, fuente_norma)
          VALUES (${programaId}, ${u.gas}, ${u.unidad},
                  ${u.limiteInferior}, ${u.limiteSuperior},
                  ${u.evacuacion}, ${u.stel}, ${u.twa}, ${NORMA_CV})
        `);
      }

      // El `hash` es único por programa: en producción sale del contenido de la
      // fila; aquí basta con que dos lecturas no choquen entre sí.
      let n = 0;
      const filas = gases.flatMap(({ umbrales: u, lecturas }) =>
        lecturas.map(
          ([t, v, esPrueba]) =>
            sql`(${programaId}, ${importacion.id}, ${u.gas}, ${EQUIPO},
               ${t}::timestamp, ${v}, ${u.unidad}, ${esPrueba ?? false},
               ${`qa${String(n++).padStart(6, '0')}`})`,
        ),
      );
      await tx.execute(sql`
        INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, fecha_local,
                                  valor, unidad, es_prueba, hash)
        VALUES ${sql.join(filas, sql`, `)}
      `);

      const filtro = sql`
        l.programa_id = ${programaId} AND l.equipo = ${EQUIPO} AND NOT l.es_prueba
      `;
      throw new Deshacer(await fn(tx, filtro, programaId));
    });
  } catch (e) {
    if (e instanceof Deshacer) return e.salida as T;
    throw e;
  }
  throw new Error('la transacción hizo COMMIT: no debería llegar aquí');
}

/** Atajo para los casos de un solo gas, que son casi todos. */
const enJornada = <T>(
  umbrales: Umbrales,
  lecturas: Lectura[],
  fn: (tx: Tx, filtro: SQL, programaId: string) => Promise<T>,
): Promise<T> => enJornadaCon([{ umbrales, lecturas }], fn);

/**
 * El servicio de producción apuntando a la jornada sembrada. Los métodos que
 * la pantalla llama solo necesitan la base y el programa, así que se les da
 * la transacción: ejecutan su propio SQL, no una copia escrita para el test.
 */
const servicioDe = (tx: Tx, programaId: string): AnalisisDatosService =>
  Object.assign(
    Object.create(AnalisisDatosService.prototype) as AnalisisDatosService,
    { db: tx, programaId: () => Promise.resolve(programaId) },
  );
describeBase('HT-91 · serie con varias jornadas', () => {
  const dia = (fecha: string, minutos: number, valor = 4): Lectura[] =>
    Array.from(
      { length: minutos / 5 + 1 },
      (_, i) =>
        [new Date(`${fecha}T06:00:00Z`).getTime() + i * 300000, valor] as [
          number,
          number,
        ],
    ).map(([t, v]) => [
      new Date(t).toISOString().slice(0, 19).replace('T', ' '),
      v,
    ]);

  it('devuelve tres TWA y elige la referencia con su límite diario, sin sumar la duración del rango', async () => {
    await enJornada(
      H2S_NORMA,
      [
        ...dia('2026-10-20', 480, 5),
        ...dia('2026-10-21', 720),
        ...dia('2026-10-22', 600),
      ],
      async (tx, _f, id) => {
        const servicio = servicioDe(tx, id);
        const serie = await servicio.serie({ equipo: EQUIPO, gas: 'H2S' });
        expect(serie.jornadas).toHaveLength(3);
        expect(serie.jornadas.map((j) => j.jornadaHoras)).toEqual([8, 12, 10]);
        expect(serie.jornadas.map((j) => j.twa)).toEqual([5, 4, 4]);
        expect(serie.jornadas.map((j) => j.limiteTwa)).toEqual([10, 5, 7]);
        expect(serie.exposicion.twa).toMatchObject({
          fecha: '2026-10-21',
          valor: 4,
        });
        expect(serie.jornadaHoras).toBe(12);
        expect(serie.umbral.twa).toBe(5);
        expect(serie.exposicion.periodoMin).toBeGreaterThan(24 * 60);
      },
    );
  });

  it('conserva la jornada insuficiente y no oculta el TWA ni las curvas del día completo', async () => {
    const serie = await enJornada(
      H2S_NORMA,
      [...dia('2026-10-20', 30), ...dia('2026-10-21', 480)],
      (tx, _f, id) => servicioDe(tx, id).serie({ equipo: EQUIPO, gas: 'H2S' }),
    );
    expect(serie.jornadas[0]).toMatchObject({ twa: null, confiable: false });
    expect(serie.jornadas[0].motivo).toMatch(/60 min medidos/);
    expect(serie.jornadas[1]).toMatchObject({ twa: 4, confiable: true });
    expect(serie.exposicion.twa?.fecha).toBe('2026-10-21');
    expect(serie.acumulado.length).toBeGreaterThan(0);
  });
});

describeBase('HU-14 · calidad en la serie y registro de la jornada', () => {
  const datos = (minutos: number, paso = 5): Lectura[] =>
    Array.from({ length: Math.floor(minutos / paso) + 1 }, (_, i) => [
      new Date(Date.UTC(2026, 9, 23, 6, i * paso))
        .toISOString()
        .slice(0, 19)
        .replace('T', ' '),
      1,
    ]);

  it('oculta STEL, TWA y sus curvas con menos de una hora y explica el motivo', async () => {
    const serie = await enJornada(H2S_NORMA, datos(55), (tx, _f, id) =>
      servicioDe(tx, id).serie({ equipo: EQUIPO, gas: 'H2S' }),
    );
    expect(serie.calidad.indicadoresDisponibles).toBe(false);
    expect(serie.calidad.motivos[0]).toMatch(/60 min medidos/);
    expect(serie.exposicion.stel).toBeNull();
    expect(serie.exposicion.twa).toBeNull();
    expect(serie.media15).toEqual([]);
    expect(serie.acumulado).toEqual([]);
    expect(serie.exposicion.pico).not.toBeNull();
    expect(serie.puntos.length).toBeGreaterThan(0);
  });

  it('marca como no confiable el TWA de dos horas y refleja la calidad por gas en la jornada', async () => {
    const { serie, jornadas } = await enJornada(
      H2S_NORMA,
      datos(120),
      async (tx, _f, id) => {
        const servicio = servicioDe(tx, id);
        return {
          serie: await servicio.serie({ equipo: EQUIPO, gas: 'H2S' }),
          jornadas: await servicio.seguridad({ equipo: EQUIPO }),
        };
      },
    );
    expect(serie.calidad.indicadoresDisponibles).toBe(true);
    expect(serie.exposicion.stel?.confiable).toBe(true);
    expect(serie.exposicion.twa?.confiable).toBe(false);
    expect(jornadas[0].calidadPorGas[0]).toMatchObject({
      gas: 'H2S',
      calidad: { coberturaMedidaMin: 120, cadenciaMin: 5 },
    });
  });

  it('una cadencia lenta confirmada sigue marcando STEL/TWA como no confiables', async () => {
    const serie = await enJornada(H2S_NORMA, datos(120, 10), (tx, _f, id) =>
      servicioDe(tx, id).serie({ equipo: EQUIPO, gas: 'H2S' }),
    );
    expect(serie.calidad.cadenciaMin).toBe(10);
    expect(serie.calidad.indicadoresDisponibles).toBe(true);
    expect(serie.exposicion.stel?.confiable).toBe(false);
    expect(serie.exposicion.twa?.confiable).toBe(false);
  });
});

/** Los episodios que vería la pantalla para esa jornada. */
const alarmasDe = (umbrales: Umbrales, lecturas: Lectura[]) =>
  enJornada(
    umbrales,
    lecturas,
    async (tx, filtro) =>
      (await tx.execute<FilaAlarma>(
        sqlAlarmas(filtro),
      )) as unknown as FilaAlarma[],
  );

/** `n` lecturas desde `inicio`, cada `pasoSeg`, todas con el mismo valor. */
function serieCada(
  inicio: string,
  n: number,
  pasoSeg: number,
  valor: number,
): Lectura[] {
  const t0 = new Date(`${inicio}Z`).getTime();
  return Array.from({ length: n }, (_, i): Lectura => {
    const t = new Date(t0 + i * pasoSeg * 1000)
      .toISOString()
      .slice(0, 19)
      .replace('T', ' ');
    return [t, valor];
  });
}

const hhmmss = (iso: string) => iso.slice(11);

// ─────────────────────────────────────────────────────────────────────────────
/**
 * La jornada del 2026-08-24 reducida a lo que hace falta: O₂ estable en 20.9
 * %vol a la cadencia de 5 min y, dentro del bloque de las 06:35, una caída de
 * 14 segundos a 19.5 con su lectura de vuelta.
 *
 * Es el caso que dio origen a la regresión. Cuando el mínimo salía del pivot
 * —que promedia por minuto— la caída aparecía como 19.55 %vol: por encima del
 * límite de 19.5, así que la pantalla no mostraba alarma alguna y el informe de
 * la jornada la daba por conforme.
 */
const CAIDA_O2: Lectura[] = [
  ...serieCada('2026-08-24T06:00:00', 8, 300, 20.9),
  ['2026-08-24 06:39:14', 19.5],
  ['2026-08-24 06:39:24', 19.5],
  // La vuelta: el gas ya está dentro de límite y el detector lo graba.
  ['2026-08-24 06:39:28', 20.6],
  ...serieCada('2026-08-24T06:40:00', 8, 300, 20.9),
];

describeBase(
  'CP-015 · el mínimo es el de la lectura cruda, y la alarma existe',
  () => {
    it('el mínimo de la jornada es 19.5, no el promedio del bloque que lo contiene', async () => {
      const { minimo, enQue, promedioDelBloque } = await enJornada(
        O2_NORMA,
        CAIDA_O2,
        async (tx, filtro) => {
          // La misma malla de producción sobre las lecturas sembradas.
          const [b] = (await tx.execute(sql`
          WITH ${cteIntervalos(sql`SELECT l.fecha_local AS t, l.valor FROM gas_lecturas l WHERE ${filtro}`)}
          SELECT b.vmin::float8 AS minimo,
                 to_char(b.t_vmin, 'HH24:MI:SS') AS en_que,
                 b.v::float8 AS promedio
          FROM bins b
          ORDER BY b.vmin
          LIMIT 1
        `)) as unknown as {
            minimo: number;
            en_que: string;
            promedio: number;
          }[];
          return {
            minimo: b.minimo,
            enQue: b.en_que,
            promedioDelBloque: b.promedio,
          };
        },
      );

      console.log(
        `    CP-015 · mínimo ${minimo} %vol a las ${enQue} | promedio de ese bloque: ${promedioDelBloque.toFixed(2)} %vol`,
      );
      expect(minimo).toBe(19.5);
      expect(enQue).toBe('06:39:14');
      // El promedio del bloque que la contiene está muy por encima del límite:
      // si el mínimo saliera de ahí, la caída no existiría para la pantalla.
      expect(promedioDelBloque).toBeGreaterThan(O2_NORMA.limiteInferior!);
    });

    it('la alarma aparece, dura 14 segundos y su pico es 19.5', async () => {
      const alarmas = await alarmasDe(O2_NORMA, CAIDA_O2);
      console.log(
        `    CP-015 · ${alarmas.length} episodio(s): ${alarmas.map((a) => `${hhmmss(a.inicio)}→${hhmmss(a.fin)} (${a.duracion_seg} s, pico ${a.pico})`).join(' | ')}`,
      );

      expect(alarmas).toHaveLength(1);
      const [a] = alarmas;
      expect(a.gas).toBe('O2');
      // O₂ se sale por deficiencia: el peor valor es el más bajo, no el más alto.
      expect(a.sentido).toBe('bajo');
      expect(a.umbral).toBe(19.5);
      expect(a.pico).toBe(19.5);
      expect(a.duracion_seg).toBe(14);
    });

    it('tocar el límite ya es cruzarlo: 19.5 contra 19.5 alarma', async () => {
      // Con `<` estricto en vez de `<=`, esta jornada no daría ninguna alarma.
      // Es el otro lado de la misma regresión, y el detector sí alarmó.
      const [a] = await alarmasDe(O2_NORMA, CAIDA_O2);
      expect(a.pico).toBe(a.umbral);
    });

    it('el fin es la lectura de vuelta, no la última fuera de límite', async () => {
      const [a] = await alarmasDe(O2_NORMA, CAIDA_O2);
      // Cortarla en la última lectura fuera (06:39:24) la dejaría en 10 s. El
      // propio detector anotó el fin a las 06:39:28.
      expect(hhmmss(a.fin)).toBe('06:39:28');
      expect(a.cierre).toBe('medido');
      expect(a.duracion_seg).toBeLessThanOrEqual(MAX_SALTO_CIERRE_SEG);
    });
  },
);

// ─────────────────────────────────────────────────────────────────────────────
/**
 * La jornada que comparten CP-016 y CP-017: H2S tranquilo muy por debajo de
 * su límite de 10 ppm, y encima los dos cruces del caso. Entre un caso y otro
 * cambia una sola cosa, la hora del segundo cruce, que es exactamente lo que
 * los dos casos contrastan.
 */
const FONDO_H2S = serieCada('2026-08-24T07:00:00', 24, 300, 2);

/** Un cruce: el gas sube sobre el límite y vuelve 30 s después. */
const cruce = (hhmm: string, pico: number): Lectura[] => [
  [`2026-08-24 ${hhmm}:00`, pico],
  [`2026-08-24 ${hhmm}:30`, 3],
];

/** Los episodios de una jornada de fondo con dos cruces a esas horas. */
const dosCruces = (primero: string, segundo: string) =>
  alarmasDe(H2S_NORMA, [
    ...FONDO_H2S,
    ...cruce(primero, 12),
    ...cruce(segundo, 11),
  ]);

// ─────────────────────────────────────────────────────────────────────────────
/**
 * CP-016 (Funcional, RQ-09 → reemplazado por SIG HU-02 CA2, 2026-10-21).
 * Esperado hasta entonces: «Los dos cruces se fusionan y se reportan como un
 * único episodio». HU-02 lo invierte: una alarma es un tramo continuo fuera de
 * límite, y si el gas vuelve a rango y sale de nuevo es otra alarma, aunque
 * pasen segundos. La fusión queda solo para el hueco sin ninguna lectura,
 * donde no se sabe si el gas volvió.
 *
 * El libro tiene que reescribir el esperado de este caso; hasta la ejecución
 * del cierre de sprint queda Pendiente.
 */
describeBase(
  'CP-016 · dos cruces cercanos con vuelta a rango son dos episodios',
  () => {
    it('a 6 minutos de distancia, con el gas de vuelta entre ellos, se reportan por separado', async () => {
      const alarmas = await dosCruces('07:10', '07:16');
      console.log(
        `    CP-016 · separación 6 min con vuelta a rango (corte sin lectura: ${CORTE_ALARMA_MIN}) → ${alarmas.length} episodio(s)`,
      );

      expect(alarmas).toHaveLength(2);
      expect(
        alarmas.map((a) => `${hhmmss(a.inicio)}→${hhmmss(a.fin)}`),
      ).toEqual(['07:10:00→07:10:30', '07:16:00→07:16:30']);
      expect(alarmas.map((a) => a.pico)).toEqual([12, 11]);
    });

    it('sin ninguna lectura entre los dos cruces, a 6 minutos, sigue siendo uno', async () => {
      // El detector no grabó nada entre 07:10 y 07:16: no hay prueba de que el
      // gas volviera, así que hasta CORTE_ALARMA_MIN es la misma alarma.
      const alarmas = await alarmasDe(H2S_NORMA, [
        ...serieCada('2026-08-24T07:00:00', 2, 300, 2),
        ['2026-08-24 07:10:00', 12],
        ['2026-08-24 07:16:00', 11],
        ['2026-08-24 07:16:30', 3],
        ...serieCada('2026-08-24T07:20:00', 4, 300, 2),
      ]);

      expect(alarmas).toHaveLength(1);
      const [a] = alarmas;
      expect(hhmmss(a.inicio)).toBe('07:10:00');
      expect(hhmmss(a.fin)).toBe('07:16:30');
      expect(a.lecturas).toBe(2);
      expect(a.pico).toBe(12);
    });

    it('una sola lectura dentro de límite entre los cruces ya los parte', async () => {
      const alarmas = await alarmasDe(H2S_NORMA, [
        ['2026-08-24 07:10:00', 12],
        ['2026-08-24 07:10:10', 9.9],
        ['2026-08-24 07:10:20', 12],
        ['2026-08-24 07:10:30', 3],
      ]);
      expect(alarmas).toHaveLength(2);
    });
  },
);

// ─────────────────────────────────────────────────────────────────────────────
/**
 * CP-017 (Límite, RQ-09). Esperado del libro: «Se reportan como dos episodios
 * independientes».
 *
 * Es el otro lado del mismo mecanismo. Sin el corte, una incidencia de la
 * mañana y otra de la tarde se sumarían en un único episodio de ocho horas,
 * que no describe ninguna de las dos.
 */
describeBase('CP-017 · dos cruces lejanos son dos episodios', () => {
  it('a 12 minutos de distancia se reportan por separado', async () => {
    const alarmas = await dosCruces('07:10', '07:22');
    console.log(
      `    CP-017 · separación 12 min (corte: ${CORTE_ALARMA_MIN}) → ${alarmas.length} episodio(s)`,
    );

    expect(alarmas).toHaveLength(2);
    expect(alarmas.map((a) => hhmmss(a.inicio))).toEqual([
      '07:10:00',
      '07:22:00',
    ]);
    expect(alarmas.map((a) => a.pico)).toEqual([12, 11]);
    // Cada episodio con su única lectura fuera de límite.
    expect(alarmas.every((a) => a.lecturas === 1)).toBe(true);
  });

  it('un minuto por encima del corte ya los parte', async () => {
    // 11 min: el primero que deja de fusionar. El caso es de tipo Límite, así
    // que lo que se verifica es el borde, no que "muy separados" dé dos.
    expect(await dosCruces('07:10', '07:21')).toHaveLength(2);
    expect(CORTE_ALARMA_MIN).toBe(10);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
/**
 * CP-032 (Funcional, RQ-23). Esperado del libro: «El episodio se dibuja con su
 * duración real y no estirado al ancho de los tramos de 5 minutos que lo
 * rodean».
 *
 * Lo que se verifica aquí es la mitad de backend: que la consulta entregue el
 * inicio, el fin y la duración al segundo, sin pasar por la malla. Si la
 * consulta ya devolviera el episodio encajado en la malla, ningún arreglo del
 * gráfico podría recuperar los 14 segundos. La otra mitad —que el gráfico
 * respete esos valores al pintarlos— es de pantalla y sigue siendo manual.
 */
describeBase('CP-032 · el episodio conserva su duración al segundo', () => {
  it('inicio y fin van al segundo, no encajados en la malla de 5 min', async () => {
    const [a] = await alarmasDe(O2_NORMA, CAIDA_O2);
    console.log(
      `    CP-032 · episodio ${hhmmss(a.inicio)} → ${hhmmss(a.fin)} = ${a.duracion_seg} s, dentro de un bloque de ${CADENCIA_MIN * 60} s`,
    );

    // Encajado en la malla, el episodio iría de 06:35:00 a 06:40:00.
    expect(hhmmss(a.inicio)).toBe('06:39:14');
    expect(hhmmss(a.fin)).toBe('06:39:28');
    expect(hhmmss(a.inicio).endsWith(':00')).toBe(false);
  });

  it('la duración es menor que un tramo de la malla y no se redondea a él', async () => {
    const [a] = await alarmasDe(O2_NORMA, CAIDA_O2);
    expect(a.duracion_seg).toBe(14);
    expect(a.duracion_seg).toBeLessThan(CADENCIA_MIN * 60);
    // Ni estirado al tramo, ni colapsado a cero por caber dentro de uno.
    expect(a.duracion_seg).not.toBe(CADENCIA_MIN * 60);
    expect(a.duracion_seg).toBeGreaterThan(0);
  });

  it('el instante del pico también es el real, no el del bloque', async () => {
    const [a] = await alarmasDe(O2_NORMA, CAIDA_O2);
    // Es el dato con el que se ancla la marca en el gráfico.
    expect(hhmmss(a.pico_en)).toBe('06:39:14');
    expect(a.pico).toBe(19.5);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
/**
 * CP-019 (Funcional, RQ-11). Pasos del libro: «Editar la alarma baja de CO a
 * 30 ppm». Esperado: «El valor deja de citar el SSOst0026 como fuente, tanto en
 * pantalla como en el PDF. Un valor editado no puede presentarse como
 * normativo».
 *
 * La cita no es decoración: es lo que permite defender un informe ante una
 * auditoría. Un número que el ingeniero ajustó puede ser mejor que el del
 * estándar, pero ya no es el del estándar, y presentarlo como tal convierte una
 * decisión de la mina en una obligación legal que nadie escribió.
 *
 * Se ejecuta el `guardarUmbral` de producción sobre la transacción. Lo que
 * verifica el caso es la mitad de datos; que la pantalla y el PDF respeten el
 * `fuenteNorma` vacío sigue siendo revisión manual.
 */
describeBase('CP-019 · un umbral editado deja de citar la norma', () => {
  /** Los valores de CO tal como los siembra el estándar. */
  const CO_TAL_CUAL: GuardarUmbralInput = {
    limiteInferior: null,
    limiteSuperior: 25,
    evacuacion: 50,
    holgura: null,
    stel: null,
    twa: 25,
    umbralCambio: 5,
  };

  /** Llama al método real del servicio con la transacción como base. */
  const guardar = (input: GuardarUmbralInput) =>
    enJornada(
      CO_NORMA,
      [['2026-08-24 06:00:00', 3]],
      async (tx, _f, programaId) => {
        const guardado = await programaContextoStorage.run(
          {
            id: programaId,
            codigo: 'CV',
            esDemo: false,
            plantillaCodigo: null,
          },
          () =>
            servicioDe(tx, programaId).guardarUmbral('CO', input, usuarioId),
        );
        // Y lo que quedó escrito, para no creerle solo al valor de retorno.
        const [fila] = (await tx.execute(sql`
          SELECT fuente_norma, limite_superior::float8 AS limite_superior
          FROM gas_umbrales
          WHERE programa_id = ${programaId} AND gas = 'CO'
        `)) as unknown as {
          fuente_norma: string | null;
          limite_superior: number;
        }[];
        return { guardado, fila };
      },
    );

  it('la alarma baja de CO a 30 ppm borra la cita del SSOst0026', async () => {
    const { guardado, fila } = await guardar({
      ...CO_TAL_CUAL,
      limiteSuperior: 30,
    });
    console.log(
      `    CP-019 · CO 25 → ${fila.limite_superior} ppm | fuente: ${guardado.fuenteNorma ?? '(ninguna)'}`,
    );

    expect(fila.limite_superior).toBe(30);
    // Ni en lo que devuelve la pantalla ni en la fila guardada.
    expect(guardado.fuenteNorma).toBeNull();
    expect(fila.fuente_norma).toBeNull();
  });

  it('guardar los mismos valores del estándar conserva la cita', async () => {
    // Abrir el formulario y darle a guardar sin tocar nada no puede costar la
    // procedencia: solo cambiar un valor la invalida.
    const { guardado, fila } = await guardar(CO_TAL_CUAL);
    expect(guardado.fuenteNorma).toBe(NORMA_CV);
    expect(fila.fuente_norma).toBe(NORMA_CV);
  });

  it('la holgura y el umbral de cambio no invalidan la cita', async () => {
    // Son ajustes de cómo se pinta y cuándo se avisa, no límites de exposición.
    const { guardado } = await guardar({
      ...CO_TAL_CUAL,
      holgura: 2,
      umbralCambio: 1,
    });
    expect(guardado.fuenteNorma).toBe(NORMA_CV);
  });

  it('al cambiar el límite no presenta una referencia sin validar para el programa', async () => {
    const { guardado } = await guardar({ ...CO_TAL_CUAL, limiteSuperior: 30 });
    // El valor vigente es el editado y ya no se cita…
    expect(guardado.limiteSuperior).toBe(30);
    expect(guardado.fuenteNorma).toBeNull();
    expect(guardado.norma).toBeNull();
  });
});

describeBase('HU-16 · límites coherentes al configurar un gas', () => {
  const base: GuardarUmbralInput = {
    limiteInferior: null,
    limiteSuperior: 25,
    evacuacion: 50,
    holgura: null,
    stel: null,
    twa: 25,
    umbralCambio: 5,
  };

  it.each([
    { nombre: 'igual al máximo', minimo: 25 },
    { nombre: 'mayor que el máximo', minimo: 26 },
  ])(
    'rechaza un mínimo $nombre y conserva los valores previos',
    async ({ minimo }) => {
      await enJornada(
        CO_NORMA,
        [['2026-08-24 06:00:00', 3]],
        async (tx, _f, programaId) => {
          const error = await servicioDe(tx, programaId)
            .guardarUmbral('CO', { ...base, limiteInferior: minimo }, usuarioId)
            .catch((e) => e);
          expect(error).toBeInstanceOf(BadRequestException);
          expect(error.getStatus()).toBe(400);
          // 0dcaefe7 (DEF-02/DEF-03) suma los valores al mensaje.
          expect(error.message).toBe(
            `El límite inferior (${minimo}) debe ser menor que el límite superior (25).`,
          );
          const [fila] = (await tx.execute(sql`
        SELECT limite_inferior, limite_superior::float8 AS superior
        FROM gas_umbrales WHERE programa_id = ${programaId} AND gas = 'CO'
      `)) as unknown as { limite_inferior: string | null; superior: number }[];
          expect(fila).toEqual({ limite_inferior: null, superior: 25 });
        },
      );
    },
  );

  it.each([
    { nombre: 'igual a la acción', evacuacion: 25 },
    { nombre: 'menor que la acción', evacuacion: 24 },
  ])('rechaza evacuación $nombre', async ({ evacuacion }) => {
    await enJornada(
      CO_NORMA,
      [['2026-08-24 06:00:00', 3]],
      async (tx, _f, programaId) => {
        const error = await servicioDe(tx, programaId)
          .guardarUmbral('CO', { ...base, evacuacion }, usuarioId)
          .catch((e) => e);
        expect(error).toBeInstanceOf(BadRequestException);
        expect(error.getStatus()).toBe(400);
        expect(error.message).toBe(
          `La alarma baja o de acción (25) debe ser menor que la alarma alta o de evacuación (${evacuacion}).`,
        );
      },
    );
  });

  it('permite una evacuación sin alarma de acción cuando esta es opcional', async () => {
    await enJornada(
      CO_NORMA,
      [['2026-08-24 06:00:00', 3]],
      async (tx, _f, programaId) => {
        const guardado = await servicioDe(tx, programaId).guardarUmbral(
          'CO',
          {
            ...base,
            limiteSuperior: null,
          },
          usuarioId,
        );
        expect(guardado.limiteSuperior).toBeNull();
        expect(guardado.evacuacion).toBe(50);
      },
    );
  });

  it('al guardar una jornada larga conserva el TWA configurado y su fuente', async () => {
    await enJornada(
      H2S_NORMA,
      [
        ['2026-08-24 05:35:58', 1],
        ['2026-08-24 18:23:26', 1],
      ],
      async (tx, _f, programaId) => {
        const servicio = servicioDe(tx, programaId);
        const serie = await servicio.serie({ equipo: EQUIPO, gas: 'H2S' });
        expect(serie.twaNorma).toBe(10);
        expect(serie.umbral.twa).not.toBe(serie.twaNorma);
        const [antes] = (await tx.execute(sql`
        SELECT updated_at FROM gas_umbrales WHERE programa_id = ${programaId} AND gas = 'H2S'
      `)) as unknown as { updated_at: Date }[];

        const guardado = await servicio.guardarUmbral(
          'H2S',
          {
            limiteInferior: serie.umbral.limiteInferior,
            limiteSuperior: serie.umbral.limiteSuperior,
            evacuacion: serie.umbral.evacuacion,
            holgura: serie.umbral.holgura,
            stel: serie.umbral.stel,
            twa: serie.twaNorma,
            umbralCambio: serie.umbral.umbralCambio,
            fuenteNorma: serie.umbral.fuenteNorma,
          },
          usuarioId,
        );
        expect(guardado.twa).toBe(10);
        expect(guardado.fuenteNorma).toBe(NORMA_CV);

        const [fila] = (await tx.execute(sql`
        SELECT twa::float8 AS twa, fuente_norma, updated_at,
          (SELECT count(*)::int FROM auditoria_acciones a WHERE a.registro_id = gas_umbrales.id) AS auditorias
        FROM gas_umbrales WHERE programa_id = ${programaId} AND gas = 'H2S'
      `)) as unknown as {
          twa: number;
          fuente_norma: string | null;
          updated_at: Date;
          auditorias: number;
        }[];
        expect(fila).toEqual({
          twa: 10,
          fuente_norma: NORMA_CV,
          updated_at: antes.updated_at,
          auditorias: 0,
        });
      },
    );
  });

  it('guarda los siete campos válidos para el gas del programa', async () => {
    const guardado = await enJornada(
      CO_NORMA,
      [['2026-08-24 06:00:00', 3]],
      async (tx, _f, programaId) => {
        const input: GuardarUmbralInput = {
          limiteInferior: 1,
          limiteSuperior: 20,
          evacuacion: 40,
          holgura: 2,
          stel: 30,
          twa: 15,
          umbralCambio: 3,
        };
        const salida = await servicioDe(tx, programaId).guardarUmbral(
          'CO',
          input,
          usuarioId,
        );
        expect(salida).toMatchObject(input);
        return salida;
      },
    );
    expect(guardado.fuenteNorma).toBeNull();
  });

  it('registra la fuente aprobada y su cambio en el historial del programa', async () => {
    await enJornada(
      CO_NORMA,
      [['2026-08-24 06:00:00', 3]],
      async (tx, _f, programaId) => {
        const servicio = servicioDe(tx, programaId);
        const guardado = await servicio.guardarUmbral(
          'CO',
          {
            ...base,
            limiteSuperior: 20,
            evacuacion: 40,
            fuenteNorma: 'Procedimiento aprobado para este programa',
          },
          usuarioId,
        );
        expect(guardado.fuenteNorma).toBe(
          'Procedimiento aprobado para este programa',
        );
        const historial = await servicio.historialUmbral('CO');
        expect(historial[0].cambioFuente).toEqual({
          antes: NORMA_CV,
          despues: 'Procedimiento aprobado para este programa',
        });
      },
    );
  });

  it('en MINSUR conserva una fuente propia al editar ajustes y la retira si cambian límites', async () => {
    await enJornada(
      CO_NORMA,
      [['2026-08-24 06:00:00', 3]],
      async (tx, _f, programaId) => {
        const servicio = servicioDe(tx, programaId);
        await programaContextoStorage.run(
          {
            id: programaId,
            codigo: 'MINSUR',
            esDemo: false,
            plantillaCodigo: null,
          },
          async () => {
            const configurado = await servicio.guardarUmbral(
              'CO',
              {
                ...base,
                fuenteNorma: 'Procedimiento interno Minsur de prueba',
              },
              usuarioId,
            );
            expect(configurado.fuenteNorma).toBe(
              'Procedimiento interno Minsur de prueba',
            );
            expect(configurado.norma).toBeNull();

            const ajuste = await servicio.guardarUmbral(
              'CO',
              {
                ...base,
                holgura: 2,
              },
              usuarioId,
            );
            expect(ajuste.fuenteNorma).toBe(
              'Procedimiento interno Minsur de prueba',
            );

            await expect(
              servicio.guardarUmbral(
                'CO',
                {
                  ...base,
                  limiteSuperior: 30,
                  fuenteNorma: 'Procedimiento interno Minsur de prueba',
                },
                usuarioId,
              ),
            ).rejects.toBeInstanceOf(BadRequestException);
            const cambiado = await servicio.guardarUmbral(
              'CO',
              {
                ...base,
                limiteSuperior: 30,
              },
              usuarioId,
            );
            expect(cambiado.fuenteNorma).toBeNull();
          },
        );
      },
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
/**
 * CP-037 (Funcional, RQ-22). Esperado del libro: «El gráfico recibe un punto
 * por cada intervalo de 5 minutos entre el primero y el último con dato. El
 * tramo sin medición viaja como hueco (null), nunca como cero, y nunca se
 * omite la categoría».
 *
 * Es el reverso de CP-008 y conviene leerlos juntos. `bins` —lo que mira
 * CP-008— solo tiene los bloques que existieron: del 06:05 salta al 06:35.
 * Eso es lo correcto para contar y promediar, y es exactamente lo que no
 * sirve para dibujar sobre un eje de categorías: el eje pondría el 06:35
 * pegado al 06:05, a la misma distancia que separa dos bloques consecutivos,
 * y media hora sin medir desaparecería del gráfico sin dejar rastro. Por eso
 * `serie()` rellena la malla con `generate_series` y marca el hueco con
 * `v: null`, que es lo que corta la línea.
 *
 * Lo que este caso verifica es el dato que recibe el gráfico. Que la librería
 * de la pantalla corte la línea en el null en vez de unir los dos extremos
 * sigue siendo comprobación manual.
 */
describeBase(
  'CP-037 · la malla del gráfico es continua y marca el hueco',
  () => {
    /** La misma jornada apagada de CP-008: medida hasta 06:05, vuelve a 06:35. */
    const APAGADO: Lectura[] = [
      ...serieCada('2026-08-24T06:00:00', 2, 300, 20.9),
      ...serieCada('2026-08-24T06:35:00', 5, 300, 20.9),
    ];

    /** La malla tal como sale de `serie()`, que es la que viaja a la pantalla. */
    const mallaDe = (lecturas: Lectura[]): Promise<BloqueMalla[]> =>
      enJornada(
        O2_NORMA,
        lecturas,
        async (tx, _f, programaId) =>
          (
            await servicioDe(tx, programaId).serie({
              equipo: EQUIPO,
              gas: 'O2',
            })
          ).intervalos,
      );

    it('hay un bloque por cada intervalo, también donde no se midió', async () => {
      const malla = await mallaDe(APAGADO);
      const marcas = malla.map((b) => b.t.slice(11, 16));
      console.log(`    CP-037 · malla enviada al gráfico: ${marcas.join(' ')}`);

      // De 06:00 a 06:55 hay 12 intervalos y los 12 están, aunque solo 7
      // tuvieron lectura. CP-008 comprueba lo contrario sobre `bins`: allí los
      // cinco del apagado no existen.
      expect(malla).toHaveLength(12);
      expect(marcas).toEqual(
        Array.from(
          { length: 12 },
          (_, i) => `06:${String(i * 5).padStart(2, '0')}`,
        ),
      );
    });

    it('dos bloques vecinos están siempre a 5 minutos, sin excepción', async () => {
      const malla = await mallaDe(APAGADO);
      // Ésta es la condición que hace legible un eje de categorías: la
      // distancia en pantalla entre dos puntos vecinos significa siempre lo
      // mismo. Si un solo par estuviera a 30 min, el eje mentiría en ese tramo.
      const saltos = malla
        .slice(1)
        .map(
          (b, i) =>
            (Date.parse(`${b.t}Z`) - Date.parse(`${malla[i].t}Z`)) / 60000,
        );
      expect([...new Set(saltos)]).toEqual([CADENCIA_MIN]);
    });

    it('el intervalo sin lectura es un hueco, no un cero', async () => {
      const malla = await mallaDe(APAGADO);
      const vacios = ['06:10', '06:15', '06:20', '06:25', '06:30'];

      for (const b of malla) {
        if (vacios.includes(b.t.slice(11, 16))) {
          // Un cero aquí dibujaría una caída de O₂ a cero: la lectura más
          // alarmante posible de un tramo del que no se sabe nada.
          expect(b.v).toBeNull();
          expect(b.min).toBeNull();
          expect(b.max).toBeNull();
          expect(b.lecturas).toBe(0);
        } else {
          expect(b.v).toBeCloseTo(20.9, 6);
          expect(b.lecturas).toBe(1);
        }
      }
      expect(malla.filter((b) => b.v === 0)).toHaveLength(0);
    });
  },
);

// ─────────────────────────────────────────────────────────────────────────────
/**
 * CP-038 (Funcional, RQ-28). Esperado del libro: «El resumen muestra una fila
 * por gas con su unidad, su pico y su mínimo fechados, y cuántas horas estuvo
 * fuera de límite. El gas patrón del bump test no se cuenta».
 *
 * Es la primera pantalla de la jornada: la que decide si alguien abre el
 * detalle o pasa a la siguiente. Hay tres formas de que mienta y las tres se
 * comprueban aquí. Mezclar los gases en una sola fila compara 19.5 %vol con
 * 2 ppm. Contar el bump test convierte los 40 ppm soplados al sensor en el
 * pico de la jornada. Y marcar fuera de límite el gas que no lo estuvo hace
 * que nadie vuelva a mirar el que sí.
 */
describeBase('CP-038 · el resumen por gas y el estado de la jornada', () => {
  /**
   * La jornada completa: O₂ con su caída de 14 s a 19.5 y H₂S tranquilo en
   * 2 ppm, muy por debajo de sus 10. Antes de empezar, el bump test: 40 ppm
   * de H₂S soplados al sensor a las 05:50 para comprobar que responde.
   */
  const JORNADA: GasSembrado[] = [
    { umbrales: O2_NORMA, lecturas: CAIDA_O2 },
    {
      umbrales: H2S_NORMA,
      lecturas: [
        bump('2026-08-24 05:50:00', 40),
        ...serieCada('2026-08-24T06:00:00', 17, 300, 2),
      ],
    },
  ];

  const resumen = (): Promise<EstadoGas[]> =>
    enJornadaCon(JORNADA, (tx, _f, programaId) =>
      servicioDe(tx, programaId).estadoGases({ equipo: EQUIPO }),
    );

  it('una fila por gas, cada una con su propia unidad', async () => {
    const filas = await resumen();
    console.log(
      `    CP-038 · ${filas
        .map((f) => `${f.gas} ${f.horasFuera}/${f.horasConDatos} h fuera`)
        .join(' | ')}`,
    );

    expect(filas).toHaveLength(2);
    expect(filas.map((f) => f.gas)).toEqual(['H2S', 'O2']);
    expect(filas.map((f) => f.unidad)).toEqual(['ppm', '%vol']);
  });

  it('el estado distingue el gas que cruzó del que no', async () => {
    const filas = await resumen();
    const porGas = new Map(filas.map((f) => [f.gas, f]));

    // O₂ tocó 19.5 en la hora de las 06; la de las 07 quedó limpia.
    expect(porGas.get('O2')!.horasConDatos).toBe(2);
    expect(porGas.get('O2')!.horasFuera).toBe(1);
    // H₂S no se acercó a sus 10 ppm en toda la jornada.
    expect(porGas.get('H2S')!.horasConDatos).toBe(2);
    expect(porGas.get('H2S')!.horasFuera).toBe(0);
  });

  it('el pico y el mínimo llevan la hora exacta de su lectura', async () => {
    const filas = await resumen();
    const o2 = filas.find((f) => f.gas === 'O2')!;

    // El mínimo es el de la caída corta y viene con su segundo, no con la
    // marca del bloque de 5 min que lo contiene: sin la hora exacta el
    // resumen no permite ir a buscarlo en el gráfico.
    expect(o2.minimo!.valor).toBeCloseTo(19.5, 6);
    expect(o2.minimo!.hora).toContain('06:39:14');
    expect(o2.pico!.valor).toBeCloseTo(20.9, 6);
  });

  it('el gas patrón del bump test no entra en el resumen', async () => {
    const filas = await resumen();
    const h2s = filas.find((f) => f.gas === 'H2S')!;

    // Los 40 ppm de las 05:50 son gas de la botella, no atmósfera del área.
    // Si contaran, el pico de H₂S sería 40 —cuatro veces su límite— y la
    // jornada tendría una tercera hora con datos.
    expect(h2s.pico!.valor).toBeCloseTo(2, 6);
    expect(h2s.pico!.valor).not.toBeCloseTo(40, 6);
    expect(h2s.horasConDatos).toBe(2);
  });
});
