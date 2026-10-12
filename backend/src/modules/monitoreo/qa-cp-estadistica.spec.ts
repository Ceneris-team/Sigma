/**
 * Ejecución QA del motor estadístico de Análisis de Datos (2026-10-12).
 *
 * El motor es código determinista: cada cifra que el asistente cite tiene que
 * salir de aquí. Las pruebas comparan contra valores calculados a mano o
 * contra valores de tablas conocidos (χ² 0,95, normal 1,96), no contra lo
 * que devuelve el propio código.
 *
 * CP-063 necesita base (aislamiento por programa y exclusión de las
 * calibraciones se deciden en el SQL). Corre dentro de una transacción que
 * siempre se deshace. Sin DATABASE_URL queda omitido, no aprobado.
 */
import { randomUUID } from 'node:crypto';
import * as dotenv from 'dotenv';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';
import {
  DiaGrupo,
  MinutoGas,
  anomalias,
  calidadSensor,
  compararGrupos,
  correlacion,
  lineaBasePorZona,
  mapaCalor,
  pChiCuadrado,
  pNormalBilateral,
  pearson,
  percentil,
  perfilHorario,
  resumir,
  tendenciaJornadas,
} from './analisis-datos-estadistica';
import {
  AnalisisDatosEstadisticaService,
  calcularEstadistica,
} from './analisis-datos-estadistica.service';
import { AnalisisDatosService } from './analisis-datos.service';

dotenv.config({ quiet: true });

// ── Datos armados a mano ─────────────────────────────────────────────────────

/** `HH:MM` del 2026-08-24 desplazado `min` minutos desde las 10:00. */
function t(min: number, dia = '2026-08-24'): string {
  const base = Date.parse(`${dia}T10:00:00Z`) + min * 60000;
  return new Date(base).toISOString().slice(0, 16);
}

function minuto(
  p: Partial<MinutoGas> & { t: string; media: number },
): MinutoGas {
  return {
    gas: 'H2S',
    unidad: 'ppm',
    minimo: p.media,
    maximo: p.media,
    n: 1,
    lat: null,
    lon: null,
    zona: null,
    ...p,
  };
}

/** H₂S de aire limpio: 50 min en 0, tres en 0,1 (el último dígito) y un pico de 3 min. */
function h2sConPico(): MinutoGas[] {
  const ms: MinutoGas[] = [];
  for (let i = 0; i < 50; i++) ms.push(minuto({ t: t(i), media: 0 }));
  for (const i of [10, 20, 30]) ms[i] = minuto({ t: t(i), media: 0.1 });
  ms.push(minuto({ t: t(60), media: 3.1, maximo: 4.0 }));
  ms.push(minuto({ t: t(61), media: 5.2, maximo: 6.6 }));
  ms.push(minuto({ t: t(62), media: 2.4 }));
  return ms;
}

describe('QA · motor estadístico de Análisis de Datos', () => {
  describe('CP-057 · descriptiva y perfil por hora del día', () => {
    it('percentiles por interpolación lineal (tipo 7, el de Excel)', () => {
      expect(percentil([1, 2, 3, 4], 0.25)).toBeCloseTo(1.75, 10);
      expect(percentil([1, 2, 3, 4], 0.5)).toBeCloseTo(2.5, 10);
      expect(percentil([7], 0.95)).toBe(7);
    });

    it('media, mediana y desviación muestral contra el cálculo a mano', () => {
      // Σ = 40, n = 8 → media 5; Σ(x−5)² = 32 → s = √(32/7) = 2,138.
      const r = resumir([2, 4, 4, 4, 5, 5, 7, 9])!;
      expect(r.n).toBe(8);
      expect(r.media).toBe(5);
      expect(r.mediana).toBe(4.5);
      expect(r.desviacion).toBeCloseTo(2.138, 3);
      expect(r.minimo).toBe(2);
      expect(r.maximo).toBe(9);
      expect(resumir([])).toBeNull();
      expect(resumir([3])!.desviacion).toBe(0);
    });

    it('agrupa por hora del reloj y conserva el máximo crudo aunque la media del minuto lo diluya', () => {
      const ms = [
        minuto({ t: '2026-08-24T10:05', media: 1 }),
        minuto({ t: '2026-08-24T10:20', media: 2, maximo: 9 }),
        minuto({ t: '2026-08-24T10:40', media: 3 }),
        minuto({ t: '2026-08-25T10:10', media: 6 }),
        minuto({ t: '2026-08-24T14:00', media: 4 }),
      ];
      const p = perfilHorario(ms);
      expect(p.map((h) => h.hora)).toEqual([10, 14]);
      // Hora 10 junta los dos días: (1 + 2 + 3 + 6) / 4 = 3.
      expect(p[0].n).toBe(4);
      expect(p[0].media).toBe(3);
      expect(p[0].maximo).toBe(6);
      expect(p[0].maximoAbsoluto).toBe(9);
      expect(p[1].n).toBe(1);
    });
  });

  describe('CP-058 · anomalías estadísticas aparte de los umbrales', () => {
    it('z robusto: con MAD = 0 usa la desviación media y marca el pico como un solo episodio', () => {
      const a = anomalias(h2sConPico(), 'z_robusto');
      expect(a.descripcion).toMatch(/desviación media absoluta/);
      expect(a.centro).toBe(0);
      expect(a.total).toBe(3);
      expect(a.puntos.map((p) => p.valor).sort()).toEqual([2.4, 3.1, 5.2]);
      expect(a.puntos.every((p) => p.sentido === 'alto')).toBe(true);
      expect(a.episodios).toHaveLength(1);
      expect(a.episodios[0]).toMatchObject({
        inicio: t(60),
        fin: t(62),
        minutos: 3,
        extremo: 5.2,
      });
    });

    it('el último dígito del sensor (0,1 ppm, un paso de resolución) no es anomalía', () => {
      for (const metodo of ['z_robusto', 'iqr'] as const) {
        const a = anomalias(h2sConPico(), metodo);
        expect(a.separacionMinima).toBeCloseTo(0.2, 6);
        expect(a.puntos.some((p) => p.valor === 0.1)).toBe(false);
      }
    });

    it('IQR (Tukey) da los límites de la caja y marca lo que sale de ellos', () => {
      // 1..20 y un 60 (21 valores, el 60 también cuenta para la caja):
      // Q1 = 6, Q3 = 16, IQR = 10 → límites 6 − 15 = −9 y 16 + 15 = 31.
      const ms = [
        ...Array.from({ length: 20 }, (_, i) =>
          minuto({ t: t(i), media: i + 1 }),
        ),
        minuto({ t: t(30), media: 60 }),
      ];
      const a = anomalias(ms, 'iqr');
      expect(a.limites).toEqual({ inferior: -9, superior: 31 });
      expect(a.total).toBe(1);
      expect(a.puntos[0].valor).toBe(60);
    });

    it('una serie que no varía no tiene anomalías posibles', () => {
      const ms = Array.from({ length: 10 }, (_, i) =>
        minuto({ t: t(i), media: 0 }),
      );
      expect(anomalias(ms).total).toBe(0);
      expect(anomalias(ms).descripcion).toMatch(/no varía/);
    });
  });

  describe('CP-059 · correlación entre gases', () => {
    it('Pearson contra casos exactos', () => {
      expect(pearson([1, 2, 3, 4, 5], [2, 4, 6, 8, 10])).toBeCloseTo(1, 10);
      expect(pearson([1, 2, 3, 4, 5], [5, 4, 3, 2, 1])).toBeCloseTo(-1, 10);
      // Un gas que no varía no tiene correlación: no es 0, es indefinida.
      expect(pearson([1, 2, 3], [0, 0, 0])).toBeNull();
    });

    it('empareja por minuto y avisa cuando n no alcanza para concluir', () => {
      const ms: MinutoGas[] = [];
      for (let i = 0; i < 40; i++) {
        ms.push(minuto({ t: t(i), gas: 'SO2', media: i }));
        ms.push(minuto({ t: t(i), gas: 'H2S', media: 2 * i + 1 }));
        if (i < 10)
          ms.push(
            minuto({
              t: t(i),
              gas: 'O2',
              unidad: '%vol',
              media: 20.9 - i / 10,
            }),
          );
      }
      const c = correlacion(ms);
      expect(c.gases).toEqual(['H2S', 'O2', 'SO2']);
      const h2sSo2 = c.pares.find((p) => p.a === 'H2S' && p.b === 'SO2')!;
      expect(h2sSo2).toMatchObject({ r: 1, n: 40, suficiente: true });
      const o2So2 = c.pares.find((p) => p.a === 'O2' && p.b === 'SO2')!;
      expect(o2So2).toMatchObject({ r: -1, n: 10, suficiente: false });
    });
  });

  describe('CP-060 · deriva y calidad del sensor', () => {
    it('SO₂ con negativos: los cuenta y da el peor valor y su hora', () => {
      const ms = [
        minuto({ t: t(0), gas: 'SO2', media: 0 }),
        minuto({ t: t(1), gas: 'SO2', media: -0.5, minimo: -2.1 }),
        minuto({ t: t(2), gas: 'SO2', media: -0.3 }),
        minuto({ t: t(3), gas: 'SO2', media: 0.2 }),
      ];
      const c = calidadSensor(ms, 'SO2');
      expect(c.minutosNegativos).toBe(2);
      expect(c.porcentajeNegativos).toBe(50);
      expect(c.minimoNegativo).toEqual({ valor: -2.1, t: t(1) });
      expect(c.alertas).toContain('lecturas_negativas');
    });

    it('una línea base que sube 0,25 ppm por hora es deriva y además está corrida', () => {
      // Cada 5 min durante 4 h, de 0 a 1 ppm.
      const ms = Array.from({ length: 49 }, (_, i) =>
        minuto({ t: t(i * 5), gas: 'SO2', media: i / 48 }),
      );
      const c = calidadSensor(ms, 'SO2');
      expect(c.derivaPorHora).toBeCloseTo(0.25, 3);
      expect(c.lineaBase).toBeCloseTo(0.5, 3);
      expect(c.alertas).toEqual(
        expect.arrayContaining(['deriva', 'linea_base_corrida']),
      );
    });

    it('O₂ clavado en 20,5 durante 90 min es valor congelado; en 20,9 (aire limpio) no', () => {
      const clavado = Array.from({ length: 90 }, (_, i) =>
        minuto({ t: t(i), gas: 'O2', unidad: '%vol', media: 20.5 }),
      );
      const c = calidadSensor(clavado, 'O2');
      expect(c.rachaConstante).toMatchObject({ minutos: 90, valor: 20.5 });
      expect(c.desvioLineaBase).toBeCloseTo(-0.4, 6);
      expect(c.alertas).toEqual(
        expect.arrayContaining(['valor_congelado', 'linea_base_corrida']),
      );

      const limpio = clavado.map((m) => ({
        ...m,
        media: 20.9,
        minimo: 20.9,
        maximo: 20.9,
      }));
      expect(calidadSensor(limpio, 'O2').alertas).toEqual([]);
    });

    it('un corte de medición también corta la racha constante', () => {
      const ms = [
        ...Array.from({ length: 40 }, (_, i) =>
          minuto({ t: t(i), gas: 'O2', media: 20.5 }),
        ),
        ...Array.from({ length: 40 }, (_, i) =>
          minuto({ t: t(100 + i), gas: 'O2', media: 20.5 }),
        ),
      ];
      const c = calidadSensor(ms, 'O2');
      expect(c.rachaConstante!.minutos).toBe(40);
      expect(c.mayorHuecoMin).toBe(60);
      expect(c.alertas).not.toContain('valor_congelado');
    });
  });

  describe('CP-061 · puntos calientes del recorrido GPS', () => {
    const LAT = -14.2;
    const LON = -70.1;
    // ~110 m al norte = 0,001° de latitud.
    const ms = [
      ...Array.from({ length: 5 }, (_, i) =>
        minuto({ t: t(i), media: 1, lat: LAT, lon: LON }),
      ),
      ...Array.from({ length: 5 }, (_, i) =>
        minuto({
          t: t(10 + i),
          media: 5,
          maximo: 6.6,
          lat: LAT + 0.001,
          lon: LON,
        }),
      ),
      minuto({ t: t(20), media: 9 }),
    ];

    it('la celda de mayor exposición va primero, con su posición relativa en metros', () => {
      const m = mapaCalor(ms, 'H2S');
      expect(m.conGps).toBe(10);
      expect(m.sinGps).toBe(1);
      expect(m.celdas[0]).toMatchObject({ maximo: 6.6, media: 5, minutos: 5 });
      expect(m.celdas[0].norteM).toBeGreaterThan(40);
      expect(m.celdas[1].norteM).toBeLessThan(-40);
      // Las dos celdas están a ~110 m entre sí.
      expect(m.celdas[0].norteM - m.celdas[1].norteM).toBeGreaterThan(100);
      expect(m.celdas[0].norteM - m.celdas[1].norteM).toBeLessThan(120);
    });

    it('para O₂ lo peor es lo más bajo', () => {
      const o2 = ms.map((x) => ({
        ...x,
        gas: 'O2',
        minimo: x.media === 5 ? 19.0 : 20.9,
        media: x.media === 5 ? 19.2 : 20.9,
      }));
      expect(mapaCalor(o2, 'O2').celdas[0].maximo).toBe(19);
    });
  });

  describe('CP-062 · comparativos que se activan solo con datos suficientes', () => {
    it('las distribuciones dan los valores de tabla', () => {
      expect(pChiCuadrado(3.841459, 1)).toBeCloseTo(0.05, 5);
      expect(pChiCuadrado(5.991465, 2)).toBeCloseTo(0.05, 5);
      expect(pChiCuadrado(11.0705, 5)).toBeCloseTo(0.05, 4);
      expect(pChiCuadrado(0, 3)).toBe(1);
      expect(pNormalBilateral(1.959964)).toBeCloseTo(0.05, 5);
    });

    it('Kruskal-Wallis contra el cálculo a mano (H = 6,818, p = 0,0090)', () => {
      const c = compararGrupos(
        new Map([
          ['A', [1, 2, 3, 4, 5]],
          ['B', [6, 7, 8, 9, 10]],
        ]),
        'equipos',
      );
      expect(c.disponible).toBe(true);
      if (!c.disponible) return;
      expect(c.h).toBeCloseTo(6.818, 3);
      expect(c.gl).toBe(1);
      expect(c.p).toBeCloseTo(0.009, 3);
      expect(c.significativo).toBe(true);
    });

    it('con menos de 5 jornadas por grupo no compara y dice por qué', () => {
      const c = compararGrupos(
        new Map([
          ['A', [1, 2, 3]],
          ['B', [4, 5, 6, 7, 8]],
        ]),
        'equipos',
      );
      expect(c).toMatchObject({ disponible: false });
      expect((c as { motivo: string }).motivo).toMatch(/A: 3/);
    });

    it('Mann-Kendall: 6 jornadas crecientes suben (S = 15, z = 2,63, p = 0,0085); 4 no alcanzan', () => {
      const dias = Array.from({ length: 6 }, (_, i) => ({
        fecha: `2026-08-${String(20 + i).padStart(2, '0')}`,
        media: i,
      }));
      const tnd = tendenciaJornadas(dias);
      expect(tnd.disponible).toBe(true);
      if (!tnd.disponible) return;
      expect(tnd.s).toBe(15);
      expect(tnd.z).toBeCloseTo(2.63, 2);
      expect(tnd.p).toBeCloseTo(0.0085, 3);
      expect(tnd.pendientePorDia).toBe(1);
      expect(tnd.sentido).toBe('sube');
      expect(tendenciaJornadas(dias.slice(0, 4))).toMatchObject({
        disponible: false,
      });
    });

    it('sin zona en las lecturas no hay línea base por zona', () => {
      expect(lineaBasePorZona(h2sConPico())).toMatchObject({
        disponible: false,
      });
    });

    it('la jornada de ejemplo (un día, un equipo) deja todo lo comparativo en "no disponible" con su advertencia', () => {
      const e = calcularEstadistica(
        'EQ1',
        h2sConPico(),
        [
          {
            equipo: 'EQ1',
            zona: null,
            turno: 'dia',
            fecha: '2026-08-24',
            gas: 'H2S',
            media: 0.2,
            minutos: 53,
          },
        ],
        new Map(),
      );
      const g = e.gases[0];
      expect(g.tendencia.disponible).toBe(false);
      expect(g.entreEquipos.disponible).toBe(false);
      expect(g.entreTurnos.disponible).toBe(false);
      expect(g.entreZonas.disponible).toBe(false);
      expect(e.advertencias.join(' ')).toMatch(
        /no es un modelo predictivo ni machine learning/,
      );
      expect(e.advertencias.join(' ')).toMatch(/Un solo día/);
      expect(e.advertencias.join(' ')).toMatch(/Un solo equipo/);
    });

    it('con 5 jornadas de dos equipos la comparación entre equipos se activa sola', () => {
      const diarios: DiaGrupo[] = [];
      for (let d = 0; d < 5; d++)
        for (const [equipo, base] of [
          ['EQ1', 0.2],
          ['EQ2', 3],
        ] as const)
          diarios.push({
            equipo,
            zona: null,
            turno: 'dia',
            fecha: `2026-09-0${d + 1}`,
            gas: 'H2S',
            media: base + d / 100,
            minutos: 60,
          });
      const e = calcularEstadistica('EQ1', h2sConPico(), diarios, new Map());
      const c = e.gases[0].entreEquipos;
      expect(c.disponible).toBe(true);
      if (!c.disponible) return;
      expect(c.grupos.map((x) => x.grupo).sort()).toEqual(['EQ1', 'EQ2']);
      expect(c.significativo).toBe(true);
      expect(e.gases[0].tendencia.disponible).toBe(true);
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// CP-063: lo que decide el SQL (programa y calibraciones). Necesita base.

const hayBase = !!process.env.DATABASE_URL;
const describeBase = hayBase ? describe : describe.skip;
if (!hayBase)
  console.warn('Sin DATABASE_URL: CP-063 queda omitido, no aprobado.');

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

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
class Deshacer<T> extends Error {
  constructor(readonly salida: T) {
    super('rollback de QA estadística');
  }
}
async function enTransaccion<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    await db.transaction(async (tx) => {
      throw new Deshacer(await fn(tx));
    });
  } catch (e) {
    if (e instanceof Deshacer) return e.salida as T;
    throw e;
  }
  throw new Error('la transacción hizo COMMIT: no debería llegar aquí');
}

describeBase('QA · estadística leída de la base', () => {
  describe('CP-063 · solo el programa de la sesión y nunca las calibraciones', () => {
    it('otro programa con el mismo número de equipo y el bump test no entran en ninguna cifra', async () => {
      const r = await enTransaccion(async (tx) => {
        const crearPrograma = async (nombre: string) => {
          const codigo = `QA-${randomUUID().slice(0, 8).toUpperCase()}`;
          const [p] = (await tx.execute(
            sql`INSERT INTO programas (nombre, codigo) VALUES (${nombre}, ${codigo}) RETURNING id`,
          )) as unknown as Array<{ id: string }>;
          const [i] = (await tx.execute(
            sql`INSERT INTO gas_importaciones (programa_id, nombre_archivo) VALUES (${p.id}, 'qa-estadistica.xlsx') RETURNING id`,
          )) as unknown as Array<{ id: string }>;
          return { programa: p.id, importacion: i.id };
        };
        const a = await crearPrograma('QA estadística A');
        const b = await crearPrograma('QA estadística B');
        const lectura = (
          pr: { programa: string; importacion: string },
          min: number,
          valor: number,
          esPrueba = false,
        ) =>
          tx.execute(sql`
            INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, fecha_local, valor, unidad, hash, es_prueba, latitud, longitud)
            VALUES (${pr.programa}, ${pr.importacion}, 'SO2', 'QA-EQ-063', ${`${t(min)}:00`}::timestamp, ${valor}, 'ppm',
                    ${randomUUID().replace(/-/g, '').slice(0, 40).padEnd(40, '0')}, ${esPrueba}, -14.2, -70.1)
          `);
        for (let m = 0; m < 10; m++) await lectura(a, m, m % 2 ? 1 : 0.5);
        await lectura(a, 11, 50, true); // Gas bump: gas patrón soplado al sensor.
        for (let m = 0; m < 10; m++) await lectura(b, m, 99);

        const analisisDatos = Object.assign(
          Object.create(AnalisisDatosService.prototype) as AnalisisDatosService,
          {
            db: tx,
            programaId: () => Promise.resolve(a.programa),
          },
        );
        const svc = new AnalisisDatosEstadisticaService(
          analisisDatos,
          tx as never,
        );
        return svc.estadistica({ equipo: 'QA-EQ-063' });
      });

      const so2 = r.gases.find((g) => g.gas === 'SO2')!;
      expect(r.equiposEnPrograma).toBe(1);
      expect(so2.resumen!.n).toBe(10);
      expect(so2.resumen!.maximo).toBe(1);
      expect(so2.perfilHorario[0].maximoAbsoluto).toBe(1);
      expect(so2.puntosCalientes.celdas[0].maximo).toBe(1);
    });
  });
});
