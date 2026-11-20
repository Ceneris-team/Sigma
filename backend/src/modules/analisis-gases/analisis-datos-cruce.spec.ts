/**
 * HT-88 · una sola regla de "fuera de límite".
 *
 * Antes la comparación estaba escrita a mano en seis sitios, en SQL y en
 * TypeScript. Ahora todos usan `analisis-datos-cruce.ts`. Aquí se comprueba
 * que la regla es la de siempre —tocar el límite ya es cruzarlo, un límite
 * nulo no se cruza— y, con una base local, que la versión SQL da exactamente
 * lo mismo que las expresiones que reemplazó, también con nulos.
 */
import { config } from 'dotenv';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import {
  cruzaInferior,
  cruzaSuperior,
  fueraDeLimites,
  sqlCruzaInferior,
  sqlCruzaSuperior,
  sqlFueraDeLimites,
} from './umbrales/analisis-datos-cruce';

config({ quiet: true });

describe('CP-108 · HT-88 · cruce de límites en TypeScript', () => {
  it('tocar el límite ya es cruzarlo (O₂ en 19.5 contra 19.5)', () => {
    expect(cruzaInferior(19.5, 19.5)).toBe(true);
    expect(cruzaInferior(19.51, 19.5)).toBe(false);
    expect(cruzaSuperior(10, 10)).toBe(true);
    expect(cruzaSuperior(9.99, 10)).toBe(false);
  });

  it('un límite o un valor nulo no se cruza', () => {
    expect(cruzaInferior(0, null)).toBe(false);
    expect(cruzaSuperior(999, null)).toBe(false);
    expect(cruzaInferior(null, 19.5)).toBe(false);
    expect(cruzaSuperior(null, 10)).toBe(false);
  });

  it('una hora está fuera si su mínimo toca el suelo o su máximo el techo', () => {
    const o2 = { limiteInferior: 19.5, limiteSuperior: 23.5 };
    expect(fueraDeLimites(19.5, 20.9, o2)).toBe(true);
    expect(fueraDeLimites(19.6, 23.5, o2)).toBe(true);
    expect(fueraDeLimites(19.6, 23.4, o2)).toBe(false);
    expect(fueraDeLimites(null, null, o2)).toBe(false);
    const h2s = { limiteInferior: null, limiteSuperior: 10 };
    expect(fueraDeLimites(0, 9.9, h2s)).toBe(false);
    expect(fueraDeLimites(0, 10, h2s)).toBe(true);
  });
});

const url = process.env.DATABASE_URL;
const esLocal =
  !!url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
const describeLocal = esLocal ? describe : describe.skip;

describeLocal(
  'CP-108 · HT-88 · el cruce en SQL da lo mismo que las expresiones que reemplazó',
  () => {
    let cliente: postgres.Sql;
    beforeAll(() => {
      cliente = postgres(url!, { max: 1, onnotice: () => {} });
    });
    afterAll(async () => {
      await cliente.end();
    });

    it('en todas las combinaciones de valor, límite y nulos', async () => {
      const db = drizzle(cliente);
      const valores = [null, 0, 9.99, 10, 10.01, 19.5, 23.5, 30];
      const limites = [null, 10, 19.5, 23.5];
      const casos = valores.flatMap((mn) =>
        valores.flatMap((mx) =>
          limites.flatMap((li) => limites.map((ls) => ({ mn, mx, li, ls }))),
        ),
      );
      const filas = sql.join(
        casos.map(
          (c) =>
            sql`(${c.mn}::numeric, ${c.mx}::numeric, ${c.li}::numeric, ${c.ls}::numeric)`,
        ),
        sql`, `,
      );
      const r = await db.execute<{
        antes_hora: boolean;
        ahora_hora: boolean;
        antes_alarma: boolean;
        ahora_alarma: boolean;
        antes_punto: boolean;
        ahora_punto: boolean;
      }>(sql`
      SELECT
        -- estadoGases (analisis-datos.service.ts antes de HT-88)
        CASE WHEN (li IS NOT NULL AND mn <= li) OR (ls IS NOT NULL AND mx >= ls)
             THEN true ELSE false END AS antes_hora,
        COALESCE(${sqlFueraDeLimites(sql`mn`, sql`mx`, sql`li`, sql`ls`)}, false) AS ahora_hora,
        -- filtro de sqlAlarmas sobre una lectura
        COALESCE((ls IS NOT NULL AND mn >= ls) OR (li IS NOT NULL AND mn <= li), false) AS antes_alarma,
        COALESCE(${sqlCruzaSuperior(sql`mn`, sql`ls`)} OR ${sqlCruzaInferior(sql`mn`, sql`li`)}, false) AS ahora_alarma,
        -- marca "cruza" de los puntos del gráfico (serie)
        COALESCE(mn >= ls OR mn <= li, false) AS antes_punto,
        COALESCE(${sqlCruzaSuperior(sql`mn`, sql`ls`)} OR ${sqlCruzaInferior(sql`mn`, sql`li`)}, false) AS ahora_punto
      FROM (VALUES ${filas}) AS c(mn, mx, li, ls)
    `);
      expect(r).toHaveLength(casos.length);
      for (const f of r) {
        expect(f.ahora_hora).toBe(f.antes_hora);
        expect(f.ahora_alarma).toBe(f.antes_alarma);
        expect(f.ahora_punto).toBe(f.antes_punto);
      }
    });
  },
);
