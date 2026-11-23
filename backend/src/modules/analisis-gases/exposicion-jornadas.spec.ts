import { config } from 'dotenv';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql, type SQL } from 'drizzle-orm';
import {
  cteIntervalos, sqlExposicion, sqlTwaAcumulado, sqlLimiteTwaJornada,
  mapJornadaExposicion, type FilaJornadaExposicion,
} from './analisis-datos.service';

config({ quiet: true });
const url = process.env.DATABASE_URL;
const local = url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
const describeSql = local ? describe : describe.skip;

describeSql('HT-91 · TWA y ajuste por día calendario del detector', () => {
  let pool: Pool;
  let db: ReturnType<typeof drizzle>;
  beforeAll(() => { pool = new Pool({ connectionString: url, connectionTimeoutMillis: 5000 }); db = drizzle(pool); });
  afterAll(async () => { await pool.end(); });

  function tramo(inicio: string, minutos: number, valor = 4): SQL {
    return sql`SELECT (${inicio}::timestamp + n * interval '1 minute') AS t, ${valor}::float8 AS valor
      FROM generate_series(0, ${minutos}::int, 5) AS n`;
  }

  async function calcular(filas: SQL, limite = 10) {
    const resultado = await db.execute(sqlExposicion(cteIntervalos(filas)));
    return (resultado.rows[0].jornadas as FilaJornadaExposicion[]).map((fila) => mapJornadaExposicion(fila, limite));
  }

  const dias = [tramo('2026-10-21 06:00:00', 480), tramo('2026-10-22 06:00:00', 720), tramo('2026-10-23 06:00:00', 600)];
  const tresDias = () => sql.join(dias, sql` UNION ALL `);

  it('un rango de tres días produce tres TWA con duración, divisor y ajuste propios', async () => {
    const jornadas = await calcular(tresDias());
    expect(jornadas.map((j) => j.fecha)).toEqual(['2026-10-21', '2026-10-22', '2026-10-23']);
    expect(jornadas.map((j) => j.jornadaHoras)).toEqual([8, 12, 10]);
    expect(jornadas.map((j) => j.horasReparto)).toEqual([8, 12, 10]);
    jornadas.forEach((j, i) => expect(j.factorJornada).toBeCloseTo([1, 0.5, 0.7][i]));
    expect(jornadas.map((j) => j.limiteTwa)).toEqual([10, 5, 7]);
    for (const j of jornadas) { expect(j.twa).toBeCloseTo(4); expect(j.confiable).toBe(true); }
  });

  it('consultar el día solo o dentro del rango da exactamente el mismo resultado', async () => {
    const juntas = await calcular(tresDias());
    for (let i = 0; i < dias.length; i++) expect((await calcular(dias[i]))[0]).toEqual(juntas[i]);
  });

  it('el último TWA de cada curva coincide con su fila y con su propio límite', async () => {
    const filas = tresDias();
    const resumen = await calcular(filas);
    const curva = await db.execute(sql`WITH ${cteIntervalos(filas)}
      SELECT to_char(t, 'YYYY-MM-DD') AS fecha, (${sqlTwaAcumulado()})::float8 AS twa,
        (${sqlLimiteTwaJornada(10)})::float8 AS limite FROM movil ORDER BY t`);
    const finales = new Map(curva.rows.map((r) => [r.fecha, r]));
    for (const j of resumen) {
      expect(Number(finales.get(j.fecha)!.twa)).toBeCloseTo(j.twa!);
      expect(Number(finales.get(j.fecha)!.limite)).toBe(j.limiteTwa);
    }
  });

  it('no topa una jornada real de 20 h en 16 ni suma las de otros días', async () => {
    const filas = sql.join([tramo('2026-10-21 00:00:00', 1200), tramo('2026-10-22 06:00:00', 480)], sql` UNION ALL `);
    const jornadas = await calcular(filas);
    expect(jornadas.map((j) => j.jornadaHoras)).toEqual([20, 8]);
    expect(jornadas[0].twa).toBeCloseTo(4);
    expect(jornadas[1].twa).toBeCloseTo(4);
  });

  it('cruzar medianoche separa el registro sin trasladar dosis al día siguiente', async () => {
    const jornadas = await calcular(tramo('2026-10-22 22:00:00', 240, 8));
    expect(jornadas.map((j) => j.fecha)).toEqual(['2026-10-22', '2026-10-23']);
    expect(jornadas.map((j) => j.jornadaMin)).toEqual([115, 120]);
    expect(jornadas.map((j) => j.horasReparto)).toEqual([8, 8]);
    expect(jornadas[0].twa).toBeCloseTo(8 * 115 / 480);
    expect(jornadas[1].twa).toBeCloseTo(2);
  });

  it('dos tramos del mismo día no inventan turnos: conserva jornada y distingue cobertura', async () => {
    const jornadas = await calcular(sql.join([
      tramo('2026-10-22 06:00:00', 240), tramo('2026-10-22 14:00:00', 240),
    ], sql` UNION ALL `));
    expect(jornadas).toHaveLength(1);
    expect(jornadas[0].jornadaHoras).toBe(12);
    expect(jornadas[0].coberturaMin).toBeLessThan(720);
    expect(jornadas[0].factorJornada).toBe(0.5);
  });

  it('una jornada insuficiente permanece en la lista con TWA no disponible', async () => {
    const jornadas = await calcular(sql.join([tramo('2026-10-21 06:00:00', 30), dias[1]], sql` UNION ALL `));
    expect(jornadas).toHaveLength(2);
    expect(jornadas[0].twa).toBeNull();
    expect(jornadas[0].motivo).toMatch(/60 min medidos/);
    expect(jornadas[1].twa).toBeCloseTo(4);
  });

  it('los gases instantáneos conservan sus días sin inventar TWA', async () => {
    const resultado = await db.execute(sqlExposicion(cteIntervalos(tresDias())));
    const jornadas = (resultado.rows[0].jornadas as FilaJornadaExposicion[]).map((j) => mapJornadaExposicion(j, null, false));
    expect(jornadas).toHaveLength(3);
    expect(jornadas.every((j) => j.twa === null && !j.aplicaExposicion)).toBe(true);
  });
});
