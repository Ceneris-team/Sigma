/**
 * Ejecución QA de MIN-56 (HT-11) · el arranque no toca otros programas ni lo ya marcado.
 * Archivo propio para que la historia se pueda correr sola
 * (`npx jest src/modules/monitoreo/qa-cp-ht11-arranque.spec.ts`). El arnés está en `qa-sprint2.harness.ts`.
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
  restos,
} from './qa-sprint2.harness';

conectarBase('CP-050');

// El describe raíz no nombra ningún CP: qa-trazabilidad le atribuiría a uno
// solo las pruebas de todos (marco §6).
describeBase('QA · MIN-56 · procesos de arranque', () => {
  jest.setTimeout(60_000);

  describe('CP-050 · el arranque no toca otros programas ni lo ya marcado', () => {
    /**
     * Dos programas con el mismo detector. Cada uno tiene un Gas bump y su
     * cola de 5 min sin marcar; el de B, además, una lectura de la cola que
     * ya estaba marcada de un arranque anterior. `xmin` cambia cuando
     * PostgreSQL reescribe una fila: si el arranque «toca» una lectura ya
     * marcada, se nota aunque el valor que escriba sea el mismo.
     */
    const jornadaConBump = (dia: string) => [
      ...cada(`${dia}T05:50:00`, 3, 60, 0.4),
      [`${dia} 05:59:06`, 5.2, { prueba: true, evento: 'Gas bump' }] as [
        string,
        number,
        { prueba: boolean; evento: string },
      ],
      [`${dia} 05:59:20`, 4.1] as [string, number],
      [`${dia} 06:00:00`, 2.0] as [string, number],
      [`${dia} 06:01:00`, 0.4] as [string, number],
      ...cada(`${dia}T06:05:00`, 3, 60, 0.4),
    ];

    it('marca solo la cola pendiente y no reescribe lo ya marcado', async () => {
      const r = await enTransaccion(async (tx) => {
        const a = await programa(tx, 'QA-HT11');
        const b = await programa(tx, 'QA-HT11');
        await sembrarLecturas(
          tx,
          a.id,
          'QA-BL-01',
          'H2S',
          'ppm',
          jornadaConBump('2026-08-24'),
        );
        await sembrarLecturas(
          tx,
          b.id,
          'QA-BL-01',
          'H2S',
          'ppm',
          jornadaConBump('2026-08-24'),
        );
        // En B la primera lectura de la cola ya la marcó un arranque anterior.
        await tx.execute(sql`
          UPDATE gas_lecturas SET es_prueba = true
          WHERE programa_id = ${b.id} AND fecha_local = '2026-08-24 05:59:20'
        `);
        const xminDe = async () =>
          new Map(
            (
              await filas<{ hash: string; x: string }>(
                tx,
                sql`SELECT hash, xmin::text AS x FROM gas_lecturas
                    WHERE programa_id IN (${a.id}, ${b.id}) AND es_prueba`,
              )
            ).map((f) => [f.hash, f.x]),
          );
        const ciclo = async () => {
          // Dentro de un SAVEPOINT la escritura toma un xid propio: una fila
          // que el arranque reescriba cambia de xmin aunque el valor sea igual.
          await tx.execute(sql`SAVEPOINT arranque`);
          const svc = analisisDe(tx, a.id);
          const marcadas = await (
            svc as unknown as {
              marcarColaDeBump: (p: null, e: null) => Promise<Set<string>>;
            }
          ).marcarColaDeBump(null, null);
          await tx.execute(sql`RELEASE SAVEPOINT arranque`);
          // Solo las de estos dos programas: la base puede tener otras.
          return [...marcadas].filter((h) =>
            [a.id, b.id].some((id) => h.startsWith(id.slice(0, 8))),
          );
        };
        const yaMarcadasAntes = await xminDe();
        const primera = await ciclo();
        const despuesPrimera = await xminDe();
        const segunda = await ciclo();
        const despuesSegunda = await xminDe();
        const cola = await filas<{
          programa: string;
          t: string;
          prueba: boolean;
        }>(
          tx,
          sql`SELECT CASE WHEN programa_id = ${a.id} THEN 'A' ELSE 'B' END AS programa,
                     to_char(fecha_local, 'HH24:MI:SS') AS t, es_prueba AS prueba
              FROM gas_lecturas WHERE programa_id IN (${a.id}, ${b.id})
                AND fecha_local BETWEEN '2026-08-24 05:59:07' AND '2026-08-24 06:04:59'
              ORDER BY 1, 2`,
        );
        return {
          yaMarcadasAntes,
          primera,
          despuesPrimera,
          segunda,
          despuesSegunda,
          cola,
        };
      });

      // Las lecturas ya marcadas antes del arranque no se reescriben.
      for (const [hash, x] of r.yaMarcadasAntes)
        expect(r.despuesPrimera.get(hash)).toBe(x);
      // La primera pasada marca la cola pendiente: en A las dos lecturas
      // altas (05:59:20 y 06:00:00), en B solo la de 06:00:00, porque la de
      // 05:59:20 ya estaba marcada.
      expect(r.primera).toHaveLength(3);
      expect(r.cola).toEqual([
        { programa: 'A', t: '05:59:20', prueba: true },
        { programa: 'A', t: '06:00:00', prueba: true },
        { programa: 'A', t: '06:01:00', prueba: false },
        { programa: 'B', t: '05:59:20', prueba: true },
        { programa: 'B', t: '06:00:00', prueba: true },
        { programa: 'B', t: '06:01:00', prueba: false },
      ]);
      // Un segundo arranque no encuentra nada que hacer y no toca ninguna fila.
      expect(r.segunda).toHaveLength(0);
      expect(r.despuesSegunda).toEqual(r.despuesPrimera);
    });

    it('no quedan procesos programados que recorran todos los programas', () => {
      // HT-11 retiró los tres crons que lo hacían. El único que queda
      // (expiración de membresías híbridas) es por usuario, no por programa.
      const fs = jest.requireActual<typeof import('node:fs')>('node:fs');
      const path = jest.requireActual<typeof import('node:path')>('node:path');
      const raiz = path.join(__dirname, '..', '..');
      const conCron: string[] = [];
      const recorrer = (d: string) => {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
          const p = path.join(d, e.name);
          if (e.isDirectory()) recorrer(p);
          else if (/\.ts$/.test(e.name) && !/\.spec\.ts$/.test(e.name)) {
            if (/@(Cron|Interval|Timeout)\(/.test(fs.readFileSync(p, 'utf8')))
              conCron.push(path.relative(raiz, p).replace(/\\/g, '/'));
          }
        }
      };
      recorrer(raiz);
      expect(conCron).toEqual([
        'modules/usuarios/equipo-trabajo-expiracion.cron.ts',
      ]);
      for (const retirado of [
        'modules/emos-sync/jobs/emos-sync.job.ts',
        'modules/equipos/jobs/calibracion-alert.job.ts',
        'modules/push-notifications/ausencias-tempranas.cron.ts',
      ])
        expect(fs.existsSync(path.join(raiz, retirado))).toBe(false);
    });

    it('no queda nada fuera de la transacción', async () => {
      expect(await restos(['QA-HT11'])).toBe(0);
    });
  });
});
