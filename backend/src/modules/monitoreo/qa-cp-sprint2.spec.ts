/**
 * Ejecución QA de los casos del MIN Sprint 2 que no tenían prueba propia
 * (Jorge Luis Sacayco Rojas, 2026-10-09):
 *
 *   CP-048 · MIN-39 (HU-17)  cada cambio de los límites vigentes queda
 *                            auditado: quién, cuándo y de cuánto a cuánto.
 *   CP-049 · MIN-55 (HT-08)  el personal de un invitado queda en su demo y no
 *                            puede enlazarse por DNI al de otro programa.
 *   CP-050 · MIN-56 (HT-11)  el proceso de arranque no reescribe lecturas de
 *                            otros programas ni las que ya estaban marcadas.
 *   CP-052 · MIN-53 (HT-02)  el aislamiento por programa, con una jornada de
 *                            Minsur y otra de Cerro Verde del mismo equipo.
 *   CP-054 · MIN-17 (HU-30)  vaciar las importaciones deja el módulo como antes
 *                            de la primera subida, sin tocar umbrales, notas ni
 *                            otros programas.
 *   DEF-07 (de PE-01)        la cola del bump no se dispara al importar un
 *                            detector que la base todavía no conocía.
 *
 * Igual que `qa-cp-registro.spec.ts`: el servicio de producción corre su
 * propio SQL contra una transacción que SIEMPRE se deshace. Nada sobrevive al
 * test —ni los programas de usar y tirar, ni las lecturas, ni la auditoría—,
 * tampoco cuando falla, y cada caso comprueba al final que no quedó nada.
 *
 * Sin DATABASE_URL los cuatro casos quedan omitidos, no aprobados.
 */
import { randomUUID } from 'node:crypto';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import * as dotenv from 'dotenv';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';
import {
  AnalisisDatosService,
  type GuardarUmbralInput,
} from './analisis-datos.service';
import { UsuariosService, LLAMADA_INTERNA } from '../usuarios/usuarios.service';
import { ProgramasService } from '../programas/programas.service';

dotenv.config({ quiet: true });

const hayBase = !!process.env.DATABASE_URL;
const describeBase = hayBase ? describe : describe.skip;
if (!hayBase) {
  console.warn(
    'Sin DATABASE_URL: CP-048, CP-049, CP-050 y CP-052 quedan omitidos, no aprobados.',
  );
}

let cx: ReturnType<typeof postgres>;
let db: ReturnType<typeof drizzle>;

beforeAll(() => {
  if (!hayBase) return;
  cx = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  db = drizzle(cx);
});
afterAll(async () => {
  if (cx) await cx.end();
});

// ─────────────────────────────────────────────────────────────────────────────
// Harness

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Señal para que `db.transaction` haga ROLLBACK devolviendo lo que midió el caso. */
class Deshacer<T> extends Error {
  constructor(readonly salida: T) {
    super('rollback de QA sprint 2');
  }
}

/** Corre `fn` dentro de una transacción que se deshace siempre. */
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

const filas = async <R>(tx: Tx, q: ReturnType<typeof sql>): Promise<R[]> =>
  (await tx.execute(q)) as unknown as R[];

/** Un programa de usar y tirar dentro de la transacción. */
async function programa(
  tx: Tx,
  prefijo: string,
  esDemo = false,
): Promise<{ id: string; codigo: string }> {
  const codigo = `${prefijo}-${randomUUID().slice(0, 8)}`.toUpperCase();
  const [p] = await filas<{ id: string }>(
    tx,
    sql`INSERT INTO programas (nombre, codigo, es_demo)
        VALUES (${`QA ${prefijo}`}, ${codigo}, ${esDemo}) RETURNING id`,
  );
  return { id: p.id, codigo };
}

/** El servicio de producción apuntando a la transacción y a un programa fijo. */
const analisisDe = (tx: Tx, programaId: string): AnalisisDatosService =>
  Object.assign(
    Object.create(AnalisisDatosService.prototype) as AnalisisDatosService,
    {
      db: tx,
      programaId: () => Promise.resolve(programaId),
      logger: { log: () => {}, warn: () => {} },
    },
  );

/** Las lecturas de un día para un programa, con un `hash` que no choca entre programas. */
async function sembrarLecturas(
  tx: Tx,
  programaId: string,
  equipo: string,
  gas: string,
  unidad: string,
  lecturas: Array<[string, number, { prueba?: boolean; evento?: string }?]>,
): Promise<void> {
  const [imp] = await filas<{ id: string }>(
    tx,
    sql`INSERT INTO gas_importaciones (programa_id, nombre_archivo)
        VALUES (${programaId}, 'qa-sprint2.xlsx') RETURNING id`,
  );
  const valores = lecturas.map(
    ([t, v, o], i) =>
      sql`(${programaId}, ${imp.id}, ${gas}, ${equipo}, ${t}::timestamp, ${v},
           ${unidad}, ${o?.prueba ?? false}, ${o?.evento ?? null},
           ${`${programaId.slice(0, 8)}${gas}${String(i).padStart(6, '0')}`.slice(0, 40)})`,
  );
  await tx.execute(sql`
    INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, fecha_local,
                              valor, unidad, es_prueba, evento, hash)
    VALUES ${sql.join(valores, sql`, `)}
  `);
}

/** `n` lecturas desde `inicio` (local, sin zona), cada `paso` segundos. */
const cada = (inicio: string, n: number, paso: number, valor: number) =>
  Array.from({ length: n }, (_, i): [string, number] => [
    new Date(new Date(`${inicio}Z`).getTime() + i * paso * 1000)
      .toISOString()
      .slice(0, 19)
      .replace('T', ' '),
    valor,
  ]);

/** El umbral de H₂S del estándar, como lo siembra la primera importación. */
async function umbralH2S(tx: Tx, programaId: string): Promise<void> {
  await tx.execute(sql`
    INSERT INTO gas_umbrales (programa_id, gas, unidad, limite_superior, evacuacion,
                              stel, twa, umbral_cambio, fuente_norma)
    VALUES (${programaId}, 'H2S', 'ppm', 10, 15, 15, 10, 1, 'SSOst0026 6.1.5.A')
  `);
}

const H2S_EDITADO: GuardarUmbralInput = {
  limiteInferior: null,
  limiteSuperior: 8,
  evacuacion: 15,
  holgura: null,
  stel: 15,
  twa: 10,
  umbralCambio: 1,
};

/** Cuántas filas de QA de este sprint quedaron fuera de la transacción. Tiene que ser 0. */
async function restos(prefijos: string[]): Promise<number> {
  const like = sql.join(
    prefijos.map((p) => sql`codigo LIKE ${`${p}-%`}`),
    sql` OR `,
  );
  const [r] = (await db.execute(
    sql`SELECT count(*)::int AS n FROM programas WHERE ${like}`,
  )) as unknown as { n: number }[];
  return r.n;
}

// ─────────────────────────────────────────────────────────────────────────────

// El describe raíz no nombra ningún CP: qa-trazabilidad le atribuiría a uno
// solo las pruebas de todos (marco §6).
describeBase('QA · MIN Sprint 2', () => {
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

  describe('CP-049 · el personal de un invitado queda en su demo', () => {
    /** El servicio de usuarios de producción sobre la transacción. */
    const usuariosDe = (tx: Tx) =>
      Object.assign(Object.create(UsuariosService.prototype) as object, {
        db: tx,
      }) as unknown as UsuariosService;

    /** El de programas, con la caché del contexto apagada. */
    const programasDe = (tx: Tx) =>
      Object.assign(Object.create(ProgramasService.prototype) as object, {
        db: tx,
        contexto: { invalidar: () => {} },
      }) as unknown as ProgramasService;

    const altaMonitorista = (tx: Tx, codigo: string, dni: string) =>
      usuariosDe(tx).crear(
        {
          nombres: 'Invitado',
          apellidos: 'De Prueba',
          email: `qa-ht08-${randomUUID().slice(0, 8)}@sigma.test`,
          contrasena: 'Clave-de-prueba-123',
          rol: 'monitorista',
          programa: codigo,
          dni,
        } as never,
        LLAMADA_INTERNA,
      );

    it('la ficha que nace con la cuenta lleva el programa del demo, no queda huérfana', async () => {
      const r = await enTransaccion(async (tx) => {
        const demo = await programa(tx, 'QA-HT08', true);
        const dni = `9${String(Date.now()).slice(-7)}`;
        await altaMonitorista(tx, demo.codigo, dni);
        const [ficha] = await filas<{ programa_origen_id: string | null }>(
          tx,
          sql`SELECT programa_origen_id FROM personal WHERE dni = ${dni}`,
        );
        return { ficha, demo };
      });
      expect(r.ficha.programa_origen_id).toBe(r.demo.id);
    });

    it('una cuenta del demo no puede enlazarse por DNI al trabajador de otro programa', async () => {
      const r = await enTransaccion(async (tx) => {
        const real = await programa(tx, 'QA-HT08');
        const demo = await programa(tx, 'QA-HT08', true);
        const dni = `8${String(Date.now()).slice(-7)}`;
        await tx.execute(sql`
          INSERT INTO personal (dni, nombres, apellidos, cargo, programa_origen_id)
          VALUES (${dni}, 'Trabajador', 'Real', 'Monitorista', ${real.id})
        `);
        let error: unknown = null;
        try {
          await altaMonitorista(tx, demo.codigo, dni);
        } catch (e) {
          error = e;
        }
        const [{ n }] = await filas<{ n: number }>(
          tx,
          sql`SELECT count(*)::int AS n FROM usuarios WHERE programa_id = ${demo.id}`,
        );
        return { error, cuentasEnDemo: n };
      });
      expect(r.error).toBeInstanceOf(ConflictException);
      expect(String((r.error as Error).message)).toMatch(/otro programa/);
      expect(r.cuentasEnDemo).toBe(0);
    });

    it('al borrar el demo se va también su personal', async () => {
      const r = await enTransaccion(async (tx) => {
        const demo = await programa(tx, 'QA-HT08', true);
        const dni = `7${String(Date.now()).slice(-7)}`;
        await altaMonitorista(tx, demo.codigo, dni);
        const programasSvc = programasDe(tx);
        await programasSvc.eliminarDemo(demo.codigo, 'owner');
        const [{ n }] = await filas<{ n: number }>(
          tx,
          sql`SELECT count(*)::int AS n FROM personal WHERE dni = ${dni}`,
        );
        return { personalQueQueda: n };
      });
      expect(r.personalQueQueda).toBe(0);
    });

    it('solo el owner puede borrar un demo', async () => {
      await expect(
        enTransaccion(async (tx) => {
          const demo = await programa(tx, 'QA-HT08', true);
          const svc = programasDe(tx);
          await svc.eliminarDemo(demo.codigo, 'administrador');
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('no queda nada fuera de la transacción', async () => {
      expect(await restos(['QA-HT08'])).toBe(0);
    });
  });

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
