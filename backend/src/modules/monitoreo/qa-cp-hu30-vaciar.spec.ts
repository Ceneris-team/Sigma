/**
 * Ejecución QA de MIN-17 (HU-30) · vaciar las importaciones del módulo.
 * Archivo propio para que la historia se pueda correr sola
 * (`npx jest src/modules/monitoreo/qa-cp-hu30-vaciar.spec.ts`). El arnés está en `qa-sprint2.harness.ts`.
 */
import { sql } from 'drizzle-orm';
import {
  describeBase,
  conectarBase,
  enTransaccion,
  filas,
  programa,
  analisisDe,
  sembrarLecturas,
  cada,
  umbralH2S,
  restos,
} from './qa-sprint2.harness';

conectarBase('CP-054');

// El describe raíz no nombra ningún CP: qa-trazabilidad le atribuiría a uno
// solo las pruebas de todos (marco §6).
describeBase('QA · MIN-17 · vaciar importaciones', () => {
  jest.setTimeout(60_000);

  describe('CP-054 · vaciar las importaciones del módulo', () => {
    it('se van los archivos y sus lecturas del programa; umbrales, notas y otros programas se quedan', async () => {
      const r = await enTransaccion(async (tx) => {
        const a = await programa(tx, 'QA-HU30');
        const b = await programa(tx, 'QA-HU30');
        // Dos importaciones en A (dos días) y una en B, del mismo detector.
        await sembrarLecturas(
          tx,
          a.id,
          'BL-01',
          'H2S',
          'ppm',
          cada('2026-08-24T06:00:00', 12, 300, 1),
        );
        await sembrarLecturas(
          tx,
          a.id,
          'BL-01',
          'CO',
          'ppm',
          cada('2026-08-25T06:00:00', 12, 300, 3),
        );
        await sembrarLecturas(
          tx,
          b.id,
          'BL-01',
          'H2S',
          'ppm',
          cada('2026-08-24T06:00:00', 12, 300, 9),
        );
        await umbralH2S(tx, a.id);
        await tx.execute(sql`
          INSERT INTO gas_justificaciones (programa_id, equipo, gas, hora, texto)
          VALUES (${a.id}, 'BL-01', 'H2S', '2026-08-24 06:00:00', 'Nota de prueba')
        `);
        const vaciado = await analisisDe(tx, a.id).limpiarImportaciones();
        const cuenta = async (tabla: string, programaId: string) => {
          const [{ n }] = await filas<{ n: number }>(
            tx,
            sql`SELECT count(*)::int AS n FROM ${sql.raw(tabla)} WHERE programa_id = ${programaId}`,
          );
          return n;
        };
        return {
          vaciado,
          a: {
            importaciones: await cuenta('gas_importaciones', a.id),
            lecturas: await cuenta('gas_lecturas', a.id),
            umbrales: await cuenta('gas_umbrales', a.id),
            notas: await cuenta('gas_justificaciones', a.id),
          },
          b: {
            importaciones: await cuenta('gas_importaciones', b.id),
            lecturas: await cuenta('gas_lecturas', b.id),
          },
          resumenA: await analisisDe(tx, a.id).resumen(),
        };
      });
      expect(r.vaciado).toEqual({ eliminadas: 2 });
      expect(r.a).toEqual({
        importaciones: 0,
        lecturas: 0,
        umbrales: 1,
        notas: 1,
      });
      expect(r.b).toEqual({ importaciones: 1, lecturas: 12 });
      // La pantalla queda como antes de la primera subida.
      expect(r.resumenA.series).toEqual([]);
      expect(r.resumenA.importaciones).toEqual([]);
    });

    it('no queda nada fuera de la transacción', async () => {
      expect(await restos(['QA-HU30'])).toBe(0);
    });
  });
});
