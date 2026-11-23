import { config } from 'dotenv';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql, type SQL } from 'drizzle-orm';
import { cteIntervalos, sqlExposicion } from './analisis-datos-serie';
import {
  sqlTwaAcumulado,
  type FilaJornadaExposicion,
} from './analisis-datos-jornada-twa';
import {
  ExposicionGasesService,
  type LecturaExposicion,
} from './exposicion.service';

/**
 * HT-09 T03 · el cálculo en TypeScript da lo mismo que el SQL que lo hacía
 * antes (`cteIntervalos` + `sqlExposicion` + `sqlTwaAcumulado`). Ese SQL
 * sigue vivo: lo usan el veredicto de jornadas y las pruebas de QA, así que
 * si uno de los dos cambia sin el otro, esta prueba lo dice.
 */

config({ quiet: true });
const url = process.env.DATABASE_URL;
const local =
  url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
const describeSql = local ? describe : describe.skip;

const calculo = new ExposicionGasesService();

/** Generador determinista: la misma serie en cada corrida. */
function azar(semilla: number) {
  let x = semilla;
  return () => {
    x = (x * 1_103_515_245 + 12_345) % 2 ** 31;
    return x / 2 ** 31;
  };
}

/**
 * Una jornada irregular: lecturas cada 5 min con retrasos de hasta 2 min,
 * ráfagas de 10 s, un apagado de media hora y negativos de deriva.
 */
function jornada(dia: string, inicioH: number, horas: number, semilla: number) {
  const r = azar(semilla);
  const filas: Array<[string, number]> = [];
  let s = Date.parse(`${dia}T00:00:00Z`) / 1000 + inicioH * 3600;
  const fin = s + horas * 3600;
  let apagado = false;
  while (s <= fin) {
    const v = Math.round((r() * 6 - 0.5) * 100) / 100;
    filas.push([new Date(s * 1000).toISOString().slice(0, 19), v]);
    if (r() < 0.05) {
      for (let k = 1; k <= 12; k++)
        filas.push([
          new Date((s + k * 10) * 1000).toISOString().slice(0, 19),
          Math.round(r() * 2000) / 100,
        ]);
      s += 130;
    }
    if (!apagado && s - fin > -horas * 1800 && r() < 0.2) {
      apagado = true;
      s += 1800;
    }
    s += 300 + Math.floor(r() * 120);
  }
  return filas;
}

const escenarios: Record<string, Array<[string, number]>> = {
  'una jornada de 8 h': jornada('2026-08-24', 6, 8, 7),
  'un turno de 12 h': jornada('2026-08-24', 6, 12, 11),
  'tres días seguidos': [
    ...jornada('2026-10-21', 6, 8, 3),
    ...jornada('2026-10-22', 18, 5.9, 5),
    ...jornada('2026-10-23', 6, 10, 9),
  ],
  'menos de una hora': jornada('2026-08-24', 6, 0.75, 13),
};

describeSql(
  'HT-09 · paridad del cálculo de exposición con el SQL de referencia',
  () => {
    let pool: Pool;
    let db: ReturnType<typeof drizzle>;
    beforeAll(() => {
      pool = new Pool({ connectionString: url, connectionTimeoutMillis: 5000 });
      db = drizzle(pool);
    });
    afterAll(async () => {
      await pool.end();
    });

    const fuente = (filas: Array<[string, number]>): SQL =>
      sql`SELECT * FROM (VALUES ${sql.join(
        filas.map(([t, v]) => sql`(${t}::timestamp, ${v}::numeric)`),
        sql`, `,
      )}) AS f(t, valor)`;
    const lecturas = (filas: Array<[string, number]>): LecturaExposicion[] =>
      filas.map(([t, v]) => ({ t, s: Date.parse(`${t}Z`) / 1000, v }));

    it.each(Object.keys(escenarios))(
      '%s: pico, mínimo, STEL, coberturas y jornadas coinciden',
      async (nombre) => {
        const filas = escenarios[nombre];
        const [ref] = (
          await db.execute(sqlExposicion(cteIntervalos(fuente(filas))))
        ).rows;
        const pasos = calculo.pasos(lecturas(filas));
        const r = calculo.calcular(lecturas(filas), {
          gas: 'H2S',
          umbral: {
            gas: 'H2S',
            unidad: 'ppm',
            limiteInferior: null,
            limiteSuperior: 10,
            stel: 5,
            twa: 2,
          } as never,
        });

        expect(r.exposicion.lecturas).toBe(Number(ref.lecturas));
        expect(r.exposicion.negativas).toBe(Number(ref.negativas));
        expect(r.exposicion.pico).toEqual({
          valor: Number(ref.pico_valor),
          hora: ref.pico_hora,
        });
        expect(r.exposicion.minimo).toEqual({
          valor: Number(ref.min_valor),
          hora: ref.min_hora,
        });
        const stel = calculo.stel(pasos)!;
        expect(stel.valor).toBeCloseTo(Number(ref.stel_valor), 9);
        expect(stel.inicio).toBe(ref.stel_inicio);
        expect(stel.coberturaMin).toBeCloseTo(Number(ref.stel_cobertura), 9);

        const medidas = calculo.jornadasMedidas(pasos);
        const esperadas = ref.jornadas as FilaJornadaExposicion[];
        expect(medidas.map((d) => d.fecha)).toEqual(
          esperadas.map((d) => d.fecha),
        );
        medidas.forEach((d, i) => {
          const e = esperadas[i];
          expect(d.inicio).toBe(e.inicio);
          expect(d.fin).toBe(e.fin);
          expect(d.lecturas).toBe(Number(e.lecturas));
          expect(d.dosis).toBeCloseTo(Number(e.dosis), 6);
          expect(d.jornada_min).toBeCloseTo(Number(e.jornada_min), 9);
          expect(d.cobertura_min).toBeCloseTo(Number(e.cobertura_min), 9);
          expect(d.cadencia_min).toBeCloseTo(Number(e.cadencia_min), 9);
        });
      },
    );

    it.each(Object.keys(escenarios))(
      '%s: la media de 15 min y el TWA acumulado coinciden lectura a lectura',
      async (nombre) => {
        const filas = escenarios[nombre];
        const ref = (
          await db.execute(sql`WITH ${cteIntervalos(fuente(filas))}
          SELECT to_char(t, 'YYYY-MM-DD"T"HH24:MI:SS') AS t, media15, cob15,
                 (${sqlTwaAcumulado()})::float8 AS acum
          FROM movil ORDER BY t`)
        ).rows as Array<{
          t: string;
          media15: number | null;
          cob15: number;
          acum: number;
        }>;
        const pasos = calculo.pasos(lecturas(filas));
        const acum = calculo.acumulado(pasos, 'twa');
        expect(pasos.map((p) => p.t)).toEqual(ref.map((f) => f.t));
        pasos.forEach((p, i) => {
          if (ref[i].media15 === null) expect(p.media15).toBeNull();
          else expect(p.media15).toBeCloseTo(Number(ref[i].media15), 9);
          expect(p.cob15).toBeCloseTo(Number(ref[i].cob15), 9);
          expect(acum[i]).toBeCloseTo(Number(ref[i].acum), 9);
        });
      },
    );
  },
);
