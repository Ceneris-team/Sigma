/**
 * Ejecución QA de MIN-53 (HT-02) · aislamiento por programa con datos de Minsur.
 * Archivo propio para que la historia se pueda correr sola
 * (`npx jest src/modules/monitoreo/qa-cp-ht02-aislamiento.spec.ts`). El arnés está en `qa-sprint2.harness.ts`.
 */
import {
  describeBase,
  conectarBase,
  enTransaccion,
  programa,
  analisisDe,
  sembrarLecturas,
  cada,
  umbralH2S,
  H2S_EDITADO,
  restos,
} from './qa-sprint2.harness';

conectarBase('CP-052');

// El describe raíz no nombra ningún CP: qa-trazabilidad le atribuiría a uno
// solo las pruebas de todos (marco §6).
describeBase('QA · MIN-53 · aislamiento por programa', () => {
  jest.setTimeout(60_000);

  describe('CP-052 · Minsur no lee la jornada de Cerro Verde aunque el detector se llame igual', () => {
    it('resumen, serie y umbrales salen solo del programa activo', async () => {
      const r = await enTransaccion(async (tx) => {
        const minsur = await programa(tx, 'QA-HT02');
        const cv = await programa(tx, 'QA-HT02');
        // Mismo detector y mismo día: la única diferencia es el programa.
        await sembrarLecturas(
          tx,
          minsur.id,
          'BL-COMPARTIDO',
          'H2S',
          'ppm',
          cada('2026-08-24T06:00:00', 12, 300, 1),
        );
        await sembrarLecturas(
          tx,
          cv.id,
          'BL-COMPARTIDO',
          'H2S',
          'ppm',
          cada('2026-08-24T06:00:00', 12, 300, 9),
        );
        await sembrarLecturas(
          tx,
          cv.id,
          'SOLO-CV',
          'CO',
          'ppm',
          cada('2026-08-24T06:00:00', 4, 300, 3),
        );
        await umbralH2S(tx, minsur.id);
        await umbralH2S(tx, cv.id);
        const svc = analisisDe(tx, minsur.id);
        const resumen = await svc.resumen();
        const serie = await svc.serie({
          equipo: 'BL-COMPARTIDO',
          gas: 'H2S',
          desde: '2026-08-24',
          hasta: '2026-08-24',
        });
        await analisisDe(tx, cv.id).guardarUmbral(
          'H2S',
          H2S_EDITADO,
          null,
          null,
        );
        const umbralMinsur = (await svc.resumen()).umbrales.find(
          (u) => u.gas === 'H2S',
        );
        return { resumen, serie, umbralMinsur };
      });
      expect(r.resumen.series.map((s) => s.equipo)).toEqual(['BL-COMPARTIDO']);
      expect(r.resumen.importaciones).toHaveLength(1);
      // Todas las horas valen 1 ppm (Minsur); ninguna 9 ppm (Cerro Verde).
      const maximos = r.serie.horas
        .map((h) => h.maximo)
        .filter((m) => m !== null);
      expect(maximos.length).toBeGreaterThan(0);
      expect(Math.max(...maximos)).toBe(1);
      // Editar el umbral en CV no mueve el de Minsur.
      expect(r.umbralMinsur?.limiteSuperior).toBe(10);
    });

    it('no queda nada fuera de la transacción', async () => {
      expect(await restos(['QA-HT02'])).toBe(0);
    });
  });
});
