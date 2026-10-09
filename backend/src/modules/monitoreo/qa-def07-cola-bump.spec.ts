/**
 * Ejecución QA de DEF-07 (de PE-01) · la cola del bump no se dispara al importar un detector nuevo.
 * Archivo propio para que la historia se pueda correr sola
 * (`npx jest src/modules/monitoreo/qa-def07-cola-bump.spec.ts`). El arnés está en `qa-sprint2.harness.ts`.
 */
import { sql } from 'drizzle-orm';
import {
  describeBase,
  conectarBase,
  enTransaccion,
  filas,
  programa,
  analisisDe,
  restos,
} from './qa-sprint2.harness';

conectarBase('DEF-07');

// El describe raíz no nombra ningún CP: qa-trazabilidad le atribuiría a uno
// solo las pruebas de todos (marco §6).
describeBase('QA · DEF-07 · cola del bump', () => {
  jest.setTimeout(60_000);

  describe('DEF-07 · la cola del bump tras importar un detector nuevo', () => {
    /**
     * Sale de PE-01: después de guardar cada archivo se busca la cola de los
     * bumps del lote. Con las filas recién escritas las estadísticas no las
     * conocen todavía —dentro de esta transacción, nunca—, que es justo la
     * condición del primer import de un detector. Sin el MATERIALIZED la
     * consulta tardaba más de un minuto con 50 000 lecturas aunque no hubiera
     * ningún bump; con él, milisegundos.
     */
    it('no se dispara con una jornada nueva sin bumps', async () => {
      const r = await enTransaccion(async (tx) => {
        const p = await programa(tx, 'QA-DEF07');
        const [imp] = await filas<{ id: string }>(
          tx,
          sql`INSERT INTO gas_importaciones (programa_id, nombre_archivo)
              VALUES (${p.id}, 'qa-def07.xlsx') RETURNING id`,
        );
        // 3 gases x 17 280 lecturas: 48 h a 10 s, sin ningún bump.
        await tx.execute(sql`
          INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, fecha_local,
                                    valor, unidad, hash)
          SELECT ${p.id}, ${imp.id}, g, 'QA-NUEVO',
                 '2026-08-24 00:00:00'::timestamp + make_interval(secs => i * 10),
                 0.4, 'ppm', md5(g || i)
          FROM unnest(ARRAY['H2S', 'CO', 'SO2']) AS g, generate_series(0, 17279) AS i
        `);
        const svc = analisisDe(tx, p.id) as unknown as {
          marcarColaDeBump: (p: string, e: string[]) => Promise<Set<string>>;
        };
        const t0 = performance.now();
        const marcadas = await svc.marcarColaDeBump(p.id, ['QA-NUEVO']);
        return { ms: performance.now() - t0, marcadas: marcadas.size };
      });
      expect(r.marcadas).toBe(0);
      expect(r.ms).toBeLessThan(5_000);
    });

    it('no queda nada fuera de la transacción', async () => {
      expect(await restos(['QA-DEF07'])).toBe(0);
    });
  });
});
