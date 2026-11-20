/**
 * Ejecución QA de los casos de cálculo del libro `QA_Casos_de_Prueba_y_RTM.xlsx`
 * (Jorge Luis Sacayco Rojas, 2026-09-28): CP-007 malla de 5 min, CP-008 corte
 * de medición, CP-010 promedio por hora, CP-011 STEL, CP-012 STEL sin
 * cobertura, CP-013 TWA y CP-014 TWA sin cobertura.
 *
 * Estos siete no caben en `qa-cp-ejecucion.spec.ts`, que es deliberadamente sin
 * base: el cálculo vive en SQL (ventanas `RANGE ... PRECEDING`, `date_bin`,
 * dosis por día) y reimplementarlo en TypeScript para "probarlo" no probaría
 * nada — se estaría comparando una copia contra sí misma.
 *
 * Lo que se hace es alimentar las MISMAS consultas de producción
 * (`cteIntervalos`, `sqlHoras`, `sqlExposicion`, las que usa `serie()`) con una
 * lista de lecturas literal en vez de la tabla. No se lee ni se escribe ninguna
 * tabla: la jornada entra como `VALUES`. Eso permite plantear la hoja de
 * control de QA que piden los casos, con números calculables a mano, y
 * verificar el SQL de verdad.
 *
 * Sin DATABASE_URL los siete casos quedan omitidos, y el reporte de trazabilidad
 * los devuelve a "Pendiente" en vez de darlos por aprobados.
 */
import * as dotenv from 'dotenv';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql, type SQL } from 'drizzle-orm';
import {
  AnalisisDatosService,
  cteIntervalos,
  sqlHoras,
  sqlExposicion,
  sqlTwaAcumulado,
  horasJornada,
  horasReparto,
  CADENCIA_MIN,
  STEL_COBERTURA_MIN,
  TWA_COBERTURA_MIN,
  stelConfiable,
  twaConfiable,
  twaDia,
  type Serie,
} from './analisis-datos.service';
import { construirHechos } from './asistente/analisis-datos-asistente.service';

dotenv.config();

const hayBase = !!process.env.DATABASE_URL;
const describeBase = hayBase ? describe : describe.skip;
if (!hayBase) {
  console.warn(
    'Sin DATABASE_URL: CP-007, CP-008 y CP-010 a CP-014 quedan omitidos, no aprobados.',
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
// La hoja de control de QA: lecturas escritas a mano, sin pasar por la base.

/** Una lectura de la hoja de control: instante local y valor. */
type Lectura = [string, number];

/** Las lecturas como fuente de `cteIntervalos`, en lugar de `gas_lecturas`. */
function hojaDeControl(filas: Lectura[]): SQL {
  const partes = filas.map(([t, v]) => sql`(${t}::timestamp, ${v}::numeric)`);
  return sql`SELECT * FROM (VALUES ${sql.join(partes, sql`, `)}) AS f(t, valor)`;
}

/** `n` lecturas desde `inicio`, cada `pasoSeg`, con el valor que diga `valor`. */
function serieCada(
  inicio: string,
  n: number,
  pasoSeg: number,
  valor: number | ((i: number) => number),
): Lectura[] {
  const t0 = new Date(`${inicio}Z`).getTime();
  return Array.from(
    { length: n },
    (_, i): Lectura => [
      new Date(t0 + i * pasoSeg * 1000)
        .toISOString()
        .slice(0, 19)
        .replace('T', ' '),
      typeof valor === 'function' ? valor(i) : valor,
    ],
  );
}

type FilaHora = {
  hora: string;
  n: number | null;
  intervalos: number | null;
  minimo: number | null;
  promedio: number | null;
  maximo: number | null;
  cambio: number | null;
};
/** Un bloque de la malla fija de `bins`, con el tiempo vigente que le tocó. */
type FilaBin = {
  b: string;
  v: number;
  vmin: number;
  vmax: number;
  n: number;
  dt_total: number;
};
type FilaExpo = {
  periodo_min: number;
  pico_valor: number | null;
  stel_valor: number | null;
  stel_cobertura: number | null;
  twa_dosis: number | null;
  twa_fecha: string | null;
  twa_cobertura: number | null;
  twa_jornada: number | null;
};

const horasDe = (filas: Lectura[]) =>
  db.execute<FilaHora>(
    sqlHoras(cteIntervalos(hojaDeControl(filas))),
  ) as unknown as Promise<FilaHora[]>;
const exposicionDe = async (filas: Lectura[]) =>
  (
    (await db.execute<FilaExpo>(
      sqlExposicion(cteIntervalos(hojaDeControl(filas))),
    )) as unknown as FilaExpo[]
  )[0];

/** Igualdad con tolerancia de coma flotante, en las unidades del gas. */
const casi = (v: number | null, esperado: number) =>
  expect(v).toBeCloseTo(esperado, 6);

/**
 * La malla de `bins` en crudo, con el tiempo vigente que `dur` repartió en
 * cada bloque. `sqlHoras` la resume por hora; aquí hace falta bloque a bloque,
 * para poder decir dónde cae la marca de cada intervalo y dónde no hay ninguna.
 */
const binsDe = (filas: Lectura[]) =>
  db.execute<FilaBin>(sql`
    WITH ${cteIntervalos(hojaDeControl(filas))}
    SELECT
      to_char(b.b, 'YYYY-MM-DD"T"HH24:MI:SS') AS b,
      b.v, b.vmin, b.vmax, b.n,
      COALESCE(
        (
          SELECT SUM(d.dt)::float8
          FROM dur d
          WHERE date_bin(make_interval(mins => ${CADENCIA_MIN}), d.t, TIMESTAMP '2000-01-01') = b.b
        ),
        0
      ) AS dt_total
    FROM bins b
    ORDER BY b.b
  `) as unknown as Promise<FilaBin[]>;

// ─────────────────────────────────────────────────────────────────────────────
/**
 * CP-007 (Funcional, RQ-05). Esperado del libro: «Las lecturas se ubican en la
 * malla fija de 5 minutos, con 12 intervalos por hora».
 *
 * La palabra que carga el caso es **fija**. Una malla que arrancara en la
 * primera lectura de cada equipo daría bloques distintos para dos detectores
 * de la misma jornada, y entonces ni las horas ni los promedios de dos equipos
 * serían comparables entre sí. Por eso `date_bin` va anclado a una fecha
 * constante y no a los datos.
 */
describeBase(
  'CP-007 · la malla de 5 min es fija, no relativa a los datos',
  () => {
    it('una hora medida entera da 12 intervalos, en las marcas de 5 en 5', async () => {
      const bins = await binsDe(serieCada('2026-08-24T06:00:00', 12, 300, 3));
      expect(bins).toHaveLength(12);
      expect(60 / CADENCIA_MIN).toBe(12);
      // Las marcas son :00, :05, … :55, sin excepción.
      expect(bins.map((x) => x.b.slice(11))).toEqual(
        Array.from(
          { length: 12 },
          (_, i) => `06:${String(i * 5).padStart(2, '0')}:00`,
        ),
      );
    });

    it('empezar a medir a las 06:02:30 no corre la malla', async () => {
      // Misma cadencia, arrancando a mitad de un bloque. Si la malla naciera en
      // la primera lectura, las marcas serían :02:30, :07:30, …
      const bins = await binsDe(serieCada('2026-08-24T06:02:30', 4, 300, 3));
      console.log(
        `    CP-007 · primera lectura 06:02:30 → primer bloque ${bins[0].b.slice(11)}`,
      );
      expect(bins[0].b).toBe('2026-08-24T06:00:00');
      expect(bins.map((x) => x.b.slice(14))).toEqual([
        '00:00',
        '05:00',
        '10:00',
        '15:00',
      ]);
    });

    it('varias lecturas del mismo bloque son un intervalo, no varios', async () => {
      // Una ráfaga de 6 lecturas cada 10 s cabe entera en el bloque de las 06:00.
      const bins = await binsDe(
        serieCada('2026-08-24T06:00:00', 6, 10, (i) => i),
      );
      expect(bins).toHaveLength(1);
      expect(bins[0].n).toBe(6);
      // El valor del bloque es el promedio de las 6, no la última ni la suma.
      casi(bins[0].v, (0 + 1 + 2 + 3 + 4 + 5) / 6);
      expect(bins[0].vmin).toBe(0);
      expect(bins[0].vmax).toBe(5);
    });
  },
);

// ─────────────────────────────────────────────────────────────────────────────
/**
 * CP-008 (Límite, RQ-05). Precondición del libro: «Jornada con el equipo
 * apagado entre las 06:08 y las 06:34». Esperado: «El tramo se presenta como
 * corte de medición. En ningún punto se dibuja ni se tabula el valor cero».
 *
 * Un cero es una afirmación: dice que se midió y que no había gas. Un corte
 * dice que no se midió. Rellenar el hueco con ceros hundiría el promedio de la
 * hora y dibujaría una caída limpia a cero justo donde no se sabe nada, que es
 * la lectura más tranquilizadora posible de un tramo sin información.
 */
describeBase('CP-008 · el tramo apagado es un corte, nunca un cero', () => {
  /**
   * La jornada del caso: medida hasta las 06:05, apagada hasta las 06:34 y de
   * vuelta a las 06:35. El detector no graba nada mientras está apagado, así
   * que el hueco es la ausencia de filas, no filas con valor 0.
   */
  const APAGADO: Lectura[] = [
    ...serieCada('2026-08-24T06:00:00', 2, 300, 7),
    ...serieCada('2026-08-24T06:35:00', 5, 300, 7),
  ];

  it('la malla salta el tramo: no hay bloques, y menos aún en cero', async () => {
    const bins = await binsDe(APAGADO);
    const marcas = bins.map((x) => x.b.slice(11, 16));
    console.log(`    CP-008 · bloques con dato: ${marcas.join(' ')}`);

    // De 06:05 se pasa a 06:35: los cinco bloques del apagado no existen.
    expect(marcas).toEqual([
      '06:00',
      '06:05',
      '06:35',
      '06:40',
      '06:45',
      '06:50',
      '06:55',
    ]);
    for (const m of ['06:10', '06:15', '06:20', '06:25', '06:30']) {
      expect(marcas).not.toContain(m);
    }
    // Y lo que sí existe vale 7: ningún bloque quedó en cero por el camino.
    expect(bins.every((x) => x.v === 7 && x.vmin === 7)).toBe(true);
  });

  it('la hora se tabula con su cobertura real, sin promediar contra ceros', async () => {
    const [h6] = await horasDe(APAGADO);
    // 7 intervalos de los 12 de la hora. Si el corte entrara como ceros, el
    // promedio sería 7 × 7/12 = 4.08 en vez de 7.
    expect(h6.intervalos).toBe(7);
    casi(h6.promedio, 7);
    expect(h6.minimo).toBe(7);
    expect(h6.minimo).not.toBe(0);
  });

  it('el apagado no cuenta como tiempo expuesto', async () => {
    const bins = await binsDe(APAGADO);
    // La última lectura antes del corte (06:05) estuvo vigente 5 min, no los
    // 30 que pasaron hasta la siguiente: `dur` topa en la cadencia. Sin ese
    // tope, media hora sin medir entraría en la dosis del TWA como si el gas
    // hubiera seguido en 7 ppm.
    const b0605 = bins.find((x) => x.b.endsWith('06:05:00'))!;
    casi(b0605.dt_total, CADENCIA_MIN * 60);

    const e = await exposicionDe(APAGADO);
    // Cobertura: 2 tramos de 5 min antes del corte y 4 después = 30 min.
    casi(e.twa_cobertura, 30);
    expect(e.twa_cobertura).not.toBeCloseTo(55, 1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describeBase(
  'CP-010 · el promedio por hora coincide con el cálculo manual',
  () => {
    // Hoja de control: una hora con sus 12 intervalos de 5 min, valores 1..12,
    // para que el promedio se pueda comprobar de cabeza. Después una hora vacía
    // (equipo apagado) y una hora con solo 3 intervalos, para la cobertura.
    const HORA_LLENA = serieCada('2026-08-24T06:00:00', 12, 300, (i) => i + 1);
    const HORA_CORTA = serieCada('2026-08-24T08:00:00', 3, 300, 4);
    const TODAS = [...HORA_LLENA, ...HORA_CORTA];

    // El oráculo, calculado aparte de la consulta: 1+2+…+12 = 78, entre 12 = 6.5.
    const PROMEDIO_MANUAL = HORA_LLENA.reduce((a, [, v]) => a + v, 0) / 12;

    it('el promedio de la hora es el de sus 12 puntos, con mínimo y máximo', async () => {
      const [h6] = await horasDe(TODAS);
      console.log(
        `    CP-010 · hoja de control: (1+2+…+12)/12 = ${PROMEDIO_MANUAL} | pantalla: ${h6.promedio}`,
      );
      expect(PROMEDIO_MANUAL).toBe(6.5);
      casi(h6.promedio, PROMEDIO_MANUAL);
      expect(h6.minimo).toBe(1);
      expect(h6.maximo).toBe(12);
    });

    it('la hora informa su cobertura: 12 intervalos de 5 min es una hora completa', async () => {
      const filas = await horasDe(TODAS);
      const h6 = filas[0];
      expect(h6.intervalos).toBe(12);
      expect(h6.n).toBe(12);
      expect((h6.intervalos ?? 0) * CADENCIA_MIN).toBe(60);

      // La hora de 3 lecturas declara 15 min de cobertura, no una hora entera.
      const h8 = filas[filas.length - 1];
      expect(h8.intervalos).toBe(3);
      expect((h8.intervalos ?? 0) * CADENCIA_MIN).toBe(15);
      casi(h8.promedio, 4);
    });

    it('la hora sin ninguna lectura sale en la tabla, vacía, no desaparece', async () => {
      const filas = await horasDe(TODAS);
      // Tres filas: 06, 07 y 08. La de las 07 es el corte de medición.
      expect(filas.map((f) => f.hora)).toEqual([
        '2026-08-24T06:00:00',
        '2026-08-24T07:00:00',
        '2026-08-24T08:00:00',
      ]);
      const h7 = filas[1];
      // Vacía de verdad: ni un cero, que se dibujaría como una caída a 0 ppm.
      expect(h7.promedio).toBeNull();
      expect(h7.minimo).toBeNull();
      expect(h7.intervalos).toBeNull();
    });

    it('el cambio respecto de la hora anterior es la resta de los promedios', async () => {
      const filas = await horasDe(TODAS);
      // 4 (hora de las 08) − 6.5 (hora de las 06) = −2.5.
      casi(filas[filas.length - 1].cambio, 4 - PROMEDIO_MANUAL);
    });
  },
);

// ─────────────────────────────────────────────────────────────────────────────
describeBase(
  'CP-011 · el STEL es la media de 15 min ponderada por tiempo',
  () => {
    /**
     * Hoja de control pensada para separar las dos formas de promediar. En el
     * cuarto de hora hay 3 lecturas de 5 min a 0 ppm y una ráfaga de 6 lecturas
     * cada 10 s a 12 ppm: la ráfaga es mayoría contándolas una a una, pero dura
     * un minuto sobre quince.
     */
    const RAFAGA: Lectura[] = [
      ['2026-08-24 08:00:00', 0],
      ['2026-08-24 08:05:00', 0],
      ['2026-08-24 08:10:00', 0],
      ['2026-08-24 08:14:00', 12],
      ['2026-08-24 08:14:10', 12],
      ['2026-08-24 08:14:20', 12],
      ['2026-08-24 08:14:30', 12],
      ['2026-08-24 08:14:40', 12],
      ['2026-08-24 08:14:50', 12],
      ['2026-08-24 08:15:00', 0],
    ];

    /**
     * El cálculo a mano que pide el caso. Cada lectura pesa lo que estuvo
     * vigente: 5 min las tres primeras (900 s a 0 ppm, pero la tercera solo dura
     * 4 min hasta la ráfaga) y 10 s cada una de la ráfaga.
     *
     *   dosis  = 12 ppm × 60 s = 720 ppm·s
     *   tiempo = 300 + 300 + 240 + 60 = 900 s
     *   STEL   = 720 / 900 = 0.8 ppm
     */
    const STEL_MANUAL = (12 * 60) / (300 + 300 + 240 + 60);
    /** La trampa: promediar contando lecturas, que es de donde salía 0.47. */
    const MEDIA_POR_CONTEO =
      RAFAGA.reduce((a, [, v]) => a + v, 0) / RAFAGA.length;

    it('el STEL coincide con la media ponderada por tiempo calculada a mano', async () => {
      const e = await exposicionDe(RAFAGA);
      console.log(
        `    CP-011 · hoja de control: 720/900 = ${STEL_MANUAL} ppm | pantalla: ${e.stel_valor} ppm`,
      );
      expect(STEL_MANUAL).toBe(0.8);
      casi(e.stel_valor, STEL_MANUAL);
    });

    it('no es la media por número de lecturas: la ráfaga no pesa 9 veces más', async () => {
      const e = await exposicionDe(RAFAGA);
      console.log(
        `    CP-011 · media por conteo (incorrecta): ${MEDIA_POR_CONTEO} ppm`,
      );
      expect(MEDIA_POR_CONTEO).toBe(7.2);
      // Nueve veces de diferencia: si alguien vuelve a promediar por conteo,
      // este caso lo dice en la primera corrida.
      expect(e.stel_valor).not.toBeCloseTo(MEDIA_POR_CONTEO, 1);
    });

    it('el STEL se calcula sobre lecturas crudas, no sobre la malla de 5 min', async () => {
      const e = await exposicionDe(RAFAGA);
      // La malla de 5 min solo ve 4 intervalos; la ráfaga de 10 s desaparecería
      // en el promedio del bloque. El pico crudo de 12 ppm tiene que sobrevivir.
      expect(e.pico_valor).toBe(12);
      // Y el cuarto de hora está cubierto entero, así que el valor es confiable.
      casi(e.stel_cobertura, 15);
      expect(stelConfiable(e.stel_cobertura)).toBe(true);
    });
  },
);

// ─────────────────────────────────────────────────────────────────────────────
/**
 * CP-012 (Límite, RQ-07). Precondición del libro: «Ventana con solo 9 de los 15
 * minutos cubiertos». Esperado: «El valor se muestra marcado como no confiable,
 * por no alcanzar los 10 minutos mínimos de cobertura».
 *
 * Las dos mitades del esperado importan por igual, y la primera es la que se
 * suele perder de vista: el valor **se muestra**. Ocultar un STEL flojo sería
 * tan incorrecto como darlo por bueno — quien mira la pantalla necesita ver el
 * número y, al lado, que se apoya en poco tiempo medido.
 */
describeBase('CP-012 · el STEL sin cobertura se marca, no se oculta', () => {
  /** 4 lecturas cada 3 min: 9 min de dato dentro del cuarto de hora. */
  const NUEVE_MIN = serieCada('2026-08-24T09:00:00', 4, 180, (i) => i + 1);

  it('con 9 de los 15 min, el valor sale pero no es confiable', async () => {
    const e = await exposicionDe(NUEVE_MIN);
    casi(e.stel_cobertura, 9);
    console.log(
      `    CP-012 · cobertura ${e.stel_cobertura} min de ${STEL_COBERTURA_MIN} exigidos · STEL ${e.stel_valor} ppm · confiable: ${stelConfiable(e.stel_cobertura)}`,
    );
    // Se muestra: hay número, y es la media ponderada de los tres tramos de
    // 3 min con valores 1, 2 y 3 → (1+2+3)×180 / 540 = 2 ppm.
    expect(e.stel_valor).not.toBeNull();
    casi(e.stel_valor, 2);
    // Y se marca.
    expect(stelConfiable(e.stel_cobertura)).toBe(false);
  });

  it('el límite son 10 minutos exactos, no 10 y algo', async () => {
    // 5 lecturas cada 150 s: 4 tramos de 150 s = 600 s = 10 min justos.
    const justo = await exposicionDe(
      serieCada('2026-08-24T09:00:00', 5, 150, (i) => i + 1),
    );
    casi(justo.stel_cobertura, STEL_COBERTURA_MIN);
    expect(stelConfiable(justo.stel_cobertura)).toBe(true);

    // Un minuto menos y deja de serlo. El caso es de tipo Límite: lo que se
    // verifica es el borde, no que "poca cobertura" dé false en general.
    expect(stelConfiable(STEL_COBERTURA_MIN - 0.01)).toBe(false);
    expect(stelConfiable(null)).toBe(false);
  });

  it('entre un cuarto flojo y uno cubierto, gana el cubierto aunque mida menos', async () => {
    // Dos lecturas de 100 ppm pegadas (media altísima, cobertura de 5.5 min)
    // frente a un cuarto de hora bien cubierto a 4 ppm.
    const pico: Lectura[] = [
      ['2026-08-24 09:00:00', 100],
      ['2026-08-24 09:00:30', 100],
    ];
    const cubierto = serieCada('2026-08-24T10:00:00', 5, 300, 4);
    const e = await exposicionDe([...pico, ...cubierto]);

    console.log(
      `    CP-012 · se eligió el cuarto de ${e.stel_valor} ppm con ${e.stel_cobertura} min, no el de 100 ppm con 5.5 min`,
    );
    // Si el orden no prefiriera la cobertura, el STEL de la jornada sería 100.
    casi(e.stel_valor, 4);
    expect(e.stel_valor).not.toBeCloseTo(100, 1);
    expect(stelConfiable(e.stel_cobertura)).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describeBase('CP-013 · el TWA sale del día de mayor dosis', () => {
  // Dos jornadas del mismo equipo, las dos de 7 h (cobertura de sobra). La del
  // 25 está a 9 ppm y la del 24 a 5 ppm: el día de mayor dosis es el 25.
  const DIA_24 = serieCada('2026-08-24T06:00:00', 85, 300, 5);
  const DIA_25 = serieCada('2026-08-25T06:00:00', 85, 300, 9);

  it('entre dos jornadas completas, el TWA es el de la de mayor dosis', async () => {
    const e = await exposicionDe([...DIA_24, ...DIA_25]);
    console.log(
      `    CP-013 · día elegido: ${e.twa_fecha} | dosis ${e.twa_dosis} ppm·s | cobertura ${e.twa_cobertura} min`,
    );
    expect(e.twa_fecha).toBe('2026-08-25');
    // A mano: 9 ppm × 84 intervalos × 300 s = 226 800 ppm·s.
    casi(e.twa_dosis, 9 * 84 * 300);
    casi(e.twa_cobertura, 420);
  });

  it('la dosis es lectura × tiempo vigente, y el TWA la reparte sobre la jornada', async () => {
    const e = await exposicionDe(DIA_24);
    // Un solo día: 5 ppm × 84 intervalos de 5 min = 126 000 ppm·s en 7 h.
    casi(e.twa_dosis, 5 * 84 * 300);
    casi(e.periodo_min, 420);
    // La jornada son las 7 h que trae el Excel, de 06:00 a 13:00, y la dosis
    // se divide entre 8 h, la jornada de la norma (HT-87, `horasReparto`).
    casi(e.twa_jornada, 420);
    expect(horasJornada(e.twa_jornada!)).toBe(7);
    const twa = twaDia(e.twa_dosis!, e.twa_jornada!);
    console.log(`    CP-013 · TWA de la jornada del 24: ${twa} ppm`);
    casi(twa, 126000 / (8 * 3600));
    casi(twa, 4.375);
  });

  it('un día con más dosis pero sin 6 h de cobertura no se elige', async () => {
    // El 25 acumula casi el triple de dosis, pero en una sola hora. Un día de
    // 1 h no es una jornada, así que gana el 24, que sí está cubierto.
    const cortoIntenso = serieCada('2026-08-25T06:00:00', 13, 300, 100);
    const e = await exposicionDe([...DIA_24, ...cortoIntenso]);
    console.log(
      `    CP-013 · el 25 acumuló ${100 * 12 * 300} ppm·s en 60 min; se eligió ${e.twa_fecha} con ${e.twa_dosis} ppm·s en ${e.twa_cobertura} min`,
    );
    expect(e.twa_fecha).toBe('2026-08-24');
    expect(twaConfiable(e.twa_cobertura)).toBe(true);
    // OBSERVACIÓN para el libro: el caso dice "el día de mayor dosis" a secas.
    // La regla real es "el día de mayor dosis de entre los que llegan a 6 h",
    // que es más defendible pero no es lo que está escrito. Conviene precisar
    // el texto del caso, no el código.
  });

  /**
   * Regresión de DEF-02 (HU-01). El TWA se repartía sobre `periodo_min`, el
   * lapso de TODA la consulta, y no sobre la jornada del día elegido. Con un
   * rango de un día salía bien; en cuanto el rango abarcaba dos, el divisor
   * saltaba a las 16 h del tope y el mismo día pasaba de 4.375 a 2.1875 ppm.
   *
   * Importa la dirección del error: el TWA salía más bajo de lo real, o sea
   * que una jornada sobreexpuesta podía presentarse como conforme. Ahora se
   * reparte sobre `twa_jornada`, las horas del propio día, con `twaDia`, la
   * misma función que usa `serie()`. Desde HT-87 ya no se acota a 8 h, así
   * que el día de 7 h se muestra como 7 h y se divide entre 8.
   */
  it('el TWA de un día no cambia porque la consulta abarque más días', async () => {
    // El 24 es el día de mayor dosis en las dos consultas: el 25 se mide a
    // menos ppm para que el rango no cambie de día elegido.
    const DIA_25_BAJO = serieCada('2026-08-25T06:00:00', 85, 300, 1);
    const solo = await exposicionDe(DIA_24);
    const enRango = await exposicionDe([...DIA_24, ...DIA_25_BAJO]);

    expect(enRango.twa_fecha).toBe('2026-08-24');
    const aSolas = twaDia(solo.twa_dosis!, solo.twa_jornada!);
    const dentro = twaDia(enRango.twa_dosis!, enRango.twa_jornada!);
    // Lo que daba el divisor viejo: el periodo de la consulta, topado en 16 h.
    const conDivisorViejo = enRango.twa_dosis! / (16 * 3600);
    console.log(
      `    CP-013 · DEF-02: el día 24 da ${aSolas} ppm solo y ${dentro} ppm en un rango de dos días (antes ${conDivisorViejo})`,
    );
    casi(aSolas, 4.375);
    casi(dentro, aSolas);
    casi(conDivisorViejo, 2.1875);
    expect(dentro).not.toBeCloseTo(conDivisorViejo, 1);
  });

  it('SIG-27: serie() devuelve el mismo TWA usando la cobertura del día, no el periodo consultado', async () => {
    const DIA_25_BAJO = serieCada('2026-08-25T06:00:00', 85, 300, 1);
    const solo = await exposicionDe(DIA_24);
    const enRango = await exposicionDe([...DIA_24, ...DIA_25_BAJO]);

    // HT-09: serie() lee las lecturas crudas y el cálculo de exposición es
    // TypeScript puro (`ExposicionGasesService`). El doble de la base entrega
    // las mismas lecturas de la hoja de control; el resto de consultas, vacías.
    const respuesta = async (filas: Lectura[], hasta: string) => {
      const lecturas = filas.map(([instante, v]) => {
        const iso = instante.replace(' ', 'T');
        return { t: iso, s: Date.parse(`${iso}Z`) / 1000, v };
      });
      const consulta = {
        from: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        limit: jest.fn().mockResolvedValue([]),
        then: (resolve: (filas: unknown[]) => unknown) =>
          Promise.resolve([]).then(resolve),
      };
      const execute = jest.fn().mockResolvedValue([]);
      execute.mockResolvedValueOnce([]).mockResolvedValueOnce(lecturas);
      const repositorio = { select: () => consulta, execute };
      const servicio = new AnalisisDatosService(repositorio as never);
      jest.spyOn(servicio, 'programaId').mockResolvedValue('sig-27-fixture');
      return servicio.serie({
        equipo: 'CP-013',
        gas: 'H2S',
        desde: '2026-08-24',
        hasta,
      });
    };

    const aSolas = await respuesta(DIA_24, '2026-08-24');
    const dentro = await respuesta([...DIA_24, ...DIA_25_BAJO], '2026-08-25');
    expect(enRango.periodo_min).toBeGreaterThan(solo.periodo_min);
    casi(solo.twa_cobertura, 420);
    casi(enRango.twa_cobertura, 420);
    expect(dentro.exposicion.twa).toEqual(aSolas.exposicion.twa);
    casi(dentro.exposicion.twa!.valor, 4.375);
    expect(dentro.exposicion.twa!.fecha).toBe('2026-08-24');
    expect(dentro.exposicion.twa!.confiable).toBe(true);
    // Se muestran las 7 h del Excel, no las 31 del rango; se divide entre 8.
    expect(dentro.jornadaHoras).toBe(7);
    expect(dentro.horasReparto).toBe(8);
    expect(dentro.factorJornada).toBe(aSolas.factorJornada);
    expect(dentro.exposicion.twa!.valor).not.toBeCloseTo(2.1875, 6);
    console.log(
      `    SIG-27 · serie(): ${aSolas.exposicion.twa!.valor} ppm solo / ${dentro.exposicion.twa!.valor} ppm en rango; cobertura ${enRango.twa_cobertura} min; periodo ${enRango.periodo_min} min`,
    );
  });

  /**
   * Lo mismo con jornadas de distinta duración, y en la curva del gráfico.
   * Con dos días de 7 h los dos se reparten sobre 7 h y el caso anterior no puede
   * distinguir "la jornada de cada día" de "la jornada del día elegido".
   *
   * Aquí el 24 mide 7 h a 5 ppm y el 25 mide 12 h a 4 ppm. El 25 acumula más
   * dosis y es el elegido. La curva del 24 se repartía sobre las 12 h del 25 y
   * acababa en 126 000 / 43 200 = 2.92 ppm; consultado solo da 4.375. Ahora
   * cada día se reparte sobre su propia jornada (`sqlTwaAcumulado`).
   */
  it('con jornadas de 7 h y 12 h, cada día acaba en su propio TWA, solo o en el rango', async () => {
    // 145 lecturas cada 5 min: 144 tramos de 300 s = 12 h justas.
    const DIA_25_LARGO = serieCada('2026-08-25T06:00:00', 145, 300, 4);
    const rango = [...DIA_24, ...DIA_25_LARGO];

    // La cifra del TWA: el elegido es el 25, repartido sobre sus 12 h.
    const e = await exposicionDe(rango);
    expect(e.twa_fecha).toBe('2026-08-25');
    casi(e.twa_cobertura, 720);
    casi(twaDia(e.twa_dosis!, e.twa_jornada!), 4);

    // La curva: el último punto de cada día, solo y dentro del rango.
    const finEnRango = await finDeCurvaPorDia(rango);
    const fin24Solo = (await finDeCurvaPorDia(DIA_24)).get('2026-08-24')!;
    const fin25Solo = (await finDeCurvaPorDia(DIA_25_LARGO)).get('2026-08-25')!;
    const conDivisorViejo = (5 * 84 * 300) / (12 * 3600);
    console.log(
      `    CP-013 · curva del 24: ${fin24Solo} ppm solo y ${finEnRango.get('2026-08-24')} ppm en el rango (antes ${conDivisorViejo}); del 25: ${finEnRango.get('2026-08-25')} ppm`,
    );
    casi(fin24Solo, 4.375);
    casi(finEnRango.get('2026-08-24')!, fin24Solo);
    expect(finEnRango.get('2026-08-24')).not.toBeCloseTo(conDivisorViejo, 1);
    casi(fin25Solo, 4);
    casi(finEnRango.get('2026-08-25')!, fin25Solo);
    // Y la curva del día elegido acaba en el mismo número que el rótulo.
    casi(finEnRango.get('2026-08-25')!, twaDia(e.twa_dosis!, e.twa_jornada!));
  });
});

/** El último valor de la curva de TWA de cada día, como la arma `serie()`. */
async function finDeCurvaPorDia(
  filas: Lectura[],
): Promise<Map<string, number>> {
  const puntos = (await db.execute<{ dia: string; acum: number }>(sql`
    WITH ${cteIntervalos(hojaDeControl(filas))}
    SELECT to_char(t, 'YYYY-MM-DD') AS dia, (${sqlTwaAcumulado()})::float8 AS acum
    FROM movil ORDER BY t
  `)) as unknown as { dia: string; acum: number }[];
  return new Map(puntos.map((p) => [p.dia, p.acum]));
}

// ─────────────────────────────────────────────────────────────────────────────
/**
 * CP-014 (Límite, RQ-08). Precondición del libro: «Jornada de 5 horas de
 * duración». Esperado: «El TWA se muestra marcado como no confiable, por no
 * alcanzar las 6 horas mínimas».
 *
 * Es el mismo criterio que CP-012 pero en la otra métrica, y aquí la razón de
 * fondo se ve mejor: el TWA reparte la dosis sobre la jornada, de modo que
 * media jornada medida da la mitad del número real. El error empuja siempre
 * hacia abajo —hacia "conforme"—, que es la dirección peligrosa en un dato de
 * seguridad. Por eso el rótulo no es un adorno.
 */
describeBase(
  'CP-014 · el TWA de una jornada corta se marca, no se oculta',
  () => {
    /** 5 h medidas: 61 lecturas a la cadencia de 5 min. */
    const JORNADA_5H = serieCada('2026-08-24T06:00:00', 61, 300, 5);

    it('con 5 h medidas, el TWA sale pero no es confiable', async () => {
      const e = await exposicionDe(JORNADA_5H);
      casi(e.twa_cobertura, 300);
      const twa = twaDia(e.twa_dosis!, e.twa_jornada!);
      console.log(
        `    CP-014 · cobertura ${e.twa_cobertura} min de ${TWA_COBERTURA_MIN} exigidos · TWA ${twa} ppm · confiable: ${twaConfiable(e.twa_cobertura)}`,
      );
      // Se muestra: 5 ppm sostenidos durante 300 min son 90 000 ppm·s, repartidos
      // sobre la jornada de 8 h de la norma → 90000 / 28800 = 3.125 ppm.
      expect(e.twa_dosis).not.toBeNull();
      casi(e.twa_dosis, 90000);
      casi(twa, 3.125);
      // Y se marca.
      expect(twaConfiable(e.twa_cobertura)).toBe(false);
    });

    it('el límite son 6 horas exactas', async () => {
      // 73 lecturas cada 5 min: 72 tramos de 300 s = 21 600 s = 360 min justos.
      const justo = await exposicionDe(
        serieCada('2026-08-24T06:00:00', 73, 300, 5),
      );
      casi(justo.twa_cobertura, TWA_COBERTURA_MIN);
      expect(twaConfiable(justo.twa_cobertura)).toBe(true);

      // Cinco minutos menos y deja de serlo.
      const corta = await exposicionDe(
        serieCada('2026-08-24T06:00:00', 72, 300, 5),
      );
      casi(corta.twa_cobertura, 355);
      expect(twaConfiable(corta.twa_cobertura)).toBe(false);
      expect(twaConfiable(null)).toBe(false);
    });

    it('la jornada corta se rotula con sus 5 h y se divide entre 8', async () => {
      const e = await exposicionDe(JORNADA_5H);
      // HT-87: la etiqueta dice las horas del Excel (antes decía "TWA · 8 h");
      // el divisor no baja de 8 h, la jornada sobre la que está escrito el
      // límite: 5 h a 5 ppm y el resto del turno sin gas son 3.125 ppm.
      casi(e.twa_jornada, 300);
      expect(horasJornada(e.twa_jornada!)).toBe(5);
      expect(horasReparto(e.twa_jornada!)).toBe(8);
      casi(twaDia(e.twa_dosis!, e.twa_jornada!), 3.125);
      // Y que 5 h no basten para afirmar nada lo dice el rótulo.
      expect(twaConfiable(e.twa_cobertura)).toBe(false);
    });
  },
);

// ─────────────────────────────────────────────────────────────────────────────
/**
 * HT-87 (SIG-731). El usuario no elige la jornada: el TWA se reparte sobre las
 * horas del día tal cual vienen en el Excel importado, de la primera a la
 * última lectura, y el rótulo del KPI dice esas mismas horas.
 */
describeBase(
  'SIG-754 · la jornada del TWA son las horas del Excel importado',
  () => {
    it('12 h importadas con el equipo apagado media hora siguen siendo 12 h', async () => {
      // 06:00–11:30 y 12:00–18:00 a 4 ppm: 30 min sin filas en medio.
      const manana = serieCada('2026-08-24T06:00:00', 67, 300, 4);
      const tarde = serieCada('2026-08-24T12:00:00', 73, 300, 4);
      const e = await exposicionDe([...manana, ...tarde]);
      casi(e.twa_jornada, 720);
      expect(horasJornada(e.twa_jornada!)).toBe(12);
      // Lo medido son 11 h 35 min (el hueco solo cuenta hasta la cadencia de
      // 5 min); el TWA reparte esa dosis sobre las 12 h del Excel.
      casi(e.twa_cobertura, 695);
      casi(twaDia(e.twa_dosis!, e.twa_jornada!), (4 * 695 * 60) / (12 * 3600));
    });

    it('la curva del gráfico acaba en el mismo TWA que el KPI', async () => {
      const e = await exposicionDe(
        serieCada('2026-08-24T06:00:00', 61, 300, 5),
      );
      const fin = (
        await finDeCurvaPorDia(serieCada('2026-08-24T06:00:00', 61, 300, 5))
      ).get('2026-08-24')!;
      casi(fin, twaDia(e.twa_dosis!, e.twa_jornada!));
      casi(fin, 3.125);
    });

    it('por encima de 8 h se divide entre las horas reales, no entre 8', async () => {
      // 12 h a 6 ppm: entre 8 h saldrían 9 ppm, una concentración que nunca hubo.
      const e = await exposicionDe(
        serieCada('2026-08-24T06:00:00', 145, 300, 6),
      );
      expect(horasReparto(e.twa_jornada!)).toBe(12);
      casi(twaDia(e.twa_dosis!, e.twa_jornada!), 6);
    });
  },
);

// ─────────────────────────────────────────────────────────────────────────────
/**
 * SIG-754 (HT-87). Una sola cifra de STEL y de TWA para la misma serie, vista
 * en el KPI, en el gráfico y en el asistente. El KPI es `sqlExposicion`, la
 * curva del gráfico sale de `movil` (media15) y los hechos del asistente se
 * arman con `construirHechos`: aquí los tres se alimentan de la misma hoja de
 * control y se comparan, sin reimplementar el cálculo.
 */
describeBase(
  'SIG-754 · KPI, gráfico y asistente muestran el mismo STEL y TWA',
  () => {
    /** 12 h a 2 ppm cada 5 min, con una subida de 20 min a 9 ppm a las 10:00. */
    const JORNADA = serieCada('2026-08-24T06:00:00', 145, 300, (i) =>
      i >= 48 && i < 52 ? 9 : 2,
    );

    const curvaStel = async (filas: Lectura[]) =>
      (await db.execute<{ media15: number | null; cob15: number }>(sql`
      WITH ${cteIntervalos(hojaDeControl(filas))}
      SELECT media15::float8 AS media15, cob15::float8 AS cob15 FROM movil ORDER BY t
    `)) as unknown as { media15: number | null; cob15: number }[];

    /** La serie que arma `serie()` con la exposición de `sqlExposicion`. */
    const serieDe = (e: FilaExpo) =>
      ({
        equipo: 'QA',
        origen: 'blackline',
        gas: 'H2S',
        unidad: 'ppm',
        umbral: { limiteInferior: null, limiteSuperior: 10, stel: 15, twa: 10 },
        horas: [],
        eventos: [],
        rafagas: [],
        exposicion: {
          pico: null,
          minimo: null,
          stel: {
            valor: e.stel_valor!,
            inicio: '2026-08-24T10:00:00',
            coberturaMin: e.stel_cobertura!,
            confiable: stelConfiable(e.stel_cobertura),
          },
          twa: {
            valor: twaDia(e.twa_dosis!, e.twa_jornada!),
            fecha: '2026-08-24',
            coberturaMin: e.twa_cobertura!,
            confiable: twaConfiable(e.twa_cobertura),
          },
          aplicaExposicion: true,
          lecturas: 145,
          negativas: 0,
          coberturaMin: 720,
          periodoMin: e.periodo_min,
        },
      }) as unknown as Serie;

    it('el STEL del KPI es el máximo de la curva STEL del gráfico', async () => {
      const e = await exposicionDe(JORNADA);
      const curva = await curvaStel(JORNADA);
      const maxCurva = Math.max(
        ...curva
          .filter((p) => p.media15 !== null && p.cob15 >= STEL_COBERTURA_MIN)
          .map((p) => p.media15!),
      );
      console.log(
        `    SIG-754 · STEL KPI ${e.stel_valor} ppm | máximo de la curva ${maxCurva} ppm`,
      );
      casi(e.stel_valor, maxCurva);
      // 15 min con 20 min a 9 ppm: el cuarto de hora más alto está entero a 9.
      casi(e.stel_valor, 9);
    });

    it('el TWA del KPI es el final de la curva TWA del gráfico', async () => {
      const e = await exposicionDe(JORNADA);
      const fin = (await finDeCurvaPorDia(JORNADA)).get('2026-08-24')!;
      casi(fin, twaDia(e.twa_dosis!, e.twa_jornada!));
    });

    it('el asistente recibe en sus hechos el mismo STEL y TWA que el KPI', async () => {
      const e = await exposicionDe(JORNADA);
      const h = construirHechos(serieDe(e));
      const stel = Math.round(e.stel_valor! * 100) / 100;
      const twa = Math.round(twaDia(e.twa_dosis!, e.twa_jornada!) * 100) / 100;
      console.log(
        `    SIG-754 · asistente STEL ${h.stel?.valor} / TWA ${h.twa?.valor} | KPI ${stel} / ${twa}`,
      );
      expect(h.stel?.valor).toBe(stel);
      expect(h.twa?.valor).toBe(twa);
      expect(h.stel?.porcentajeDelLimite).toBe(
        Math.round((e.stel_valor! / 15) * 100),
      );
    });

    it('con 12 h importadas el asistente analiza sobre 12 h, no sobre 8', async () => {
      // 12 h a 6 ppm: repartidas entre 8 h darían 9 ppm, una concentración que nunca hubo.
      const e = await exposicionDe(
        serieCada('2026-08-24T06:00:00', 145, 300, 6),
      );
      const h = construirHechos(serieDe(e));
      expect(horasJornada(e.twa_jornada!)).toBe(12);
      expect(h.twa?.valor).toBe(6);
    });
  },
);
