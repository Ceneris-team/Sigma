/**
 * Ejecución QA de MIN-39 (HU-17) · auditar cambios de límites.
 * Archivo propio para que la historia se pueda correr sola
 * (`npx jest src/modules/monitoreo/qa-cp-hu17-auditoria.spec.ts`). El arnés está en `qa-sprint2.harness.ts`.
 */
import { sql } from 'drizzle-orm';
import {
  describeBase,
  conectarBase,
  enTransaccion,
  filas,
  programa,
  analisisDe,
  umbralH2S,
  H2S_EDITADO,
  restos,
} from './qa-sprint2.harness';

conectarBase('CP-048');

// El describe raíz no nombra ningún CP: qa-trazabilidad le atribuiría a uno
// solo las pruebas de todos (marco §6).
describeBase('QA · MIN-39 · auditoría de límites', () => {
  jest.setTimeout(60_000);

  describe('CP-048 · cada cambio de los límites vigentes queda auditado', () => {
    it('registra quién, cuándo y de cuánto a cuánto, solo del campo que cambió', async () => {
      const r = await enTransaccion(async (tx) => {
        const p = await programa(tx, 'QA-HU17');
        await umbralH2S(tx, p.id);
        const [u] = await filas<{ id: string }>(
          tx,
          sql`SELECT id FROM usuarios WHERE email = 'owner@sigma.pe' LIMIT 1`,
        );
        const svc = analisisDe(tx, p.id);
        const antes = Date.now();
        await svc.guardarUmbral('h2s', H2S_EDITADO, u?.id ?? null, '10.0.0.7');
        const historial = await svc.historialUmbral('H2S');
        const [audit] = await filas<{
          ip_origen: string;
          tabla_afectada: string;
        }>(
          tx,
          sql`SELECT ip_origen, tabla_afectada FROM auditoria_acciones
              WHERE accion = 'gas_umbral.actualizar'
                AND registro_id = (SELECT id FROM gas_umbrales WHERE programa_id = ${p.id})`,
        );
        return { historial, audit, antes, hayOwner: !!u };
      });

      expect(r.historial).toHaveLength(1);
      const [cambio] = r.historial;
      // De cuánto a cuánto: solo el campo tocado, no los siete.
      expect(cambio.cambios).toEqual([
        { campo: 'limiteSuperior', antes: 10, despues: 8 },
      ]);
      // Cuándo: en esta corrida, no una fecha fija.
      expect(Date.parse(cambio.fecha)).toBeGreaterThanOrEqual(r.antes - 5_000);
      // Quién: el nombre de la cuenta que guardó, cuando la hay.
      if (r.hayOwner) expect(cambio.usuario).toBe('Owner Sigma');
      expect(r.audit.tabla_afectada).toBe('gas_umbrales');
      expect(r.audit.ip_origen).toBe('10.0.0.7');
    });

    it('guardar sin cambiar ningún valor no deja registro', async () => {
      const historial = await enTransaccion(async (tx) => {
        const p = await programa(tx, 'QA-HU17');
        await umbralH2S(tx, p.id);
        const svc = analisisDe(tx, p.id);
        await svc.guardarUmbral(
          'H2S',
          { ...H2S_EDITADO, limiteSuperior: 10 },
          null,
          null,
        );
        return svc.historialUmbral('H2S');
      });
      expect(historial).toEqual([]);
    });

    it('lista los cambios del más reciente al más antiguo', async () => {
      const historial = await enTransaccion(async (tx) => {
        const p = await programa(tx, 'QA-HU17');
        await umbralH2S(tx, p.id);
        const svc = analisisDe(tx, p.id);
        await svc.guardarUmbral('H2S', H2S_EDITADO, null, null);
        // `now()` es el mismo en toda la transacción: se separan a mano.
        await tx.execute(
          sql`UPDATE auditoria_acciones SET created_at = created_at - interval '1 minute'
              WHERE accion = 'gas_umbral.actualizar'
                AND registro_id = (SELECT id FROM gas_umbrales WHERE programa_id = ${p.id})`,
        );
        await svc.guardarUmbral('H2S', { ...H2S_EDITADO, twa: 5 }, null, null);
        return svc.historialUmbral('H2S');
      });
      expect(historial.map((h) => h.cambios.map((c) => c.campo))).toEqual([
        ['twa'],
        ['limiteSuperior'],
      ]);
    });

    it('el historial de un programa no muestra los cambios de otro', async () => {
      const r = await enTransaccion(async (tx) => {
        const a = await programa(tx, 'QA-HU17');
        const b = await programa(tx, 'QA-HU17');
        await umbralH2S(tx, a.id);
        await umbralH2S(tx, b.id);
        await analisisDe(tx, b.id).guardarUmbral(
          'H2S',
          H2S_EDITADO,
          null,
          null,
        );
        return {
          deA: await analisisDe(tx, a.id).historialUmbral('H2S'),
          deB: await analisisDe(tx, b.id).historialUmbral('H2S'),
        };
      });
      expect(r.deA).toEqual([]);
      expect(r.deB).toHaveLength(1);
    });

    it('no queda nada fuera de la transacción', async () => {
      expect(await restos(['QA-HU17'])).toBe(0);
    });
  });
});
