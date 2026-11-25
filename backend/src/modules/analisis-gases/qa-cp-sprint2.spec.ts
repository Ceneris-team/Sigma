/**
 * Ejecución QA de las historias del MIN Sprint 2 que no tenían caso
 * (2026-10-09): CP-048 la auditoría de los límites (MIN-39 · HU-17), CP-049 el
 * personal de un invitado que queda en su programa (MIN-55 · HT-08) y CP-050
 * los procesos de arranque que no tocan otros programas (MIN-56 · HT-11).
 *
 * Los tres necesitan base: lo que se verifica es lo que queda escrito
 * (`auditoria_acciones`, `personal.programa_origen_id`, `gas_lecturas`), y eso
 * lo decide el SQL del servicio de producción, no una copia escrita aquí.
 *
 * Todo ocurre dentro de una transacción que SIEMPRE se deshace: no queda ni el
 * programa, ni el usuario, ni la ficha de personal, ni una lectura.
 *
 * Sin DATABASE_URL los tres casos quedan omitidos, no aprobados.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ConflictException } from '@nestjs/common';
import * as dotenv from 'dotenv';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';
import {
  AnalisisDatosService,
  type GuardarUmbralInput,
} from './analisis-datos.service';
import { LLAMADA_INTERNA, UsuariosService } from '../usuarios/usuarios.service';
import { ImportacionGasesService } from './importacion/importacion.service';

dotenv.config({ quiet: true });

const hayBase = !!process.env.DATABASE_URL;
const describeBase = hayBase ? describe : describe.skip;
if (!hayBase) {
  console.warn(
    'Sin DATABASE_URL: CP-048, CP-049 y CP-050 quedan omitidos, no aprobados.',
  );
}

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

// ─────────────────────────────────────────────────────────────────────────────
// Harness: cada caso dentro de una transacción que se deshace.

/** Señal de que el caso terminó: la única forma de que `db.transaction` haga ROLLBACK. */
class Deshacer<T> extends Error {
  constructor(readonly salida: T) {
    super('rollback del sprint 2 de QA');
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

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

const filas = <T>(r: unknown) => r as T[];

/** Un programa nuevo dentro de la transacción. */
async function programa(tx: Tx, nombre: string) {
  const codigo = `QA-${randomUUID().slice(0, 8).toUpperCase()}`;
  const [p] = filas<{ id: string }>(
    await tx.execute(sql`
      INSERT INTO programas (nombre, codigo) VALUES (${nombre}, ${codigo})
      RETURNING id
    `),
  );
  return { id: p.id, codigo };
}

/** El servicio de análisis de producción, con la transacción como base. */
const analisisDe = (tx: Tx, programaId: string): AnalisisDatosService =>
  Object.assign(
    Object.create(AnalisisDatosService.prototype) as AnalisisDatosService,
    { db: tx, programaId: () => Promise.resolve(programaId) },
  );

/** El servicio de usuarios de producción, con la transacción como base. */
const usuariosDe = (tx: Tx): UsuariosService =>
  Object.assign(Object.create(UsuariosService.prototype) as UsuariosService, {
    db: tx,
  });

// ─────────────────────────────────────────────────────────────────────────────

// El título de este describe no puede nombrar ningún caso: `qa-trazabilidad`
// se queda con el primer CP-nnn de los títulos padre.
describeBase('QA · historias del MIN Sprint 2', () => {
  jest.setTimeout(60_000);

  describe('CP-048 · cada cambio de un límite vigente queda auditado (HU-17)', () => {
    /** H₂S con los valores del estándar, y lo que dijo el equipo aparte. */
    const H2S: GuardarUmbralInput = {
      limiteInferior: null,
      limiteSuperior: 10,
      evacuacion: 15,
      holgura: null,
      stel: 15,
      twa: 10,
      umbralCambio: 1,
    };

    async function conUmbral<T>(
      fn: (c: {
        tx: Tx;
        svc: AnalisisDatosService;
        otro: AnalisisDatosService;
        usuarioId: string;
        programaId: string;
      }) => Promise<T>,
    ) {
      return enTransaccion(async (tx) => {
        const p = await programa(tx, 'QA auditoría');
        const otro = await programa(tx, 'QA otro programa');
        for (const id of [p.id, otro.id]) {
          await tx.execute(sql`
            INSERT INTO gas_umbrales (programa_id, gas, unidad, limite_superior, evacuacion,
                                      stel, twa, umbral_cambio, limite_superior_equipo, fuente_equipo)
            VALUES (${id}, 'H2S', 'ppm', '10', '15', '15', '10', '1', '20', 'qa-equipo.xlsx')
          `);
        }
        const [rol] = filas<{ id: string }>(
          await tx.execute(
            sql`SELECT id FROM roles WHERE nombre = 'lider_proyecto' LIMIT 1`,
          ),
        );
        const [u] = filas<{ id: string }>(
          await tx.execute(sql`
            INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, programa_id)
            VALUES (${rol.id}, 'Ingeniero', 'QA', ${`qa-${randomUUID()}@sigma.test`}, 'x', ${p.id})
            RETURNING id
          `),
        );
        return fn({
          tx,
          svc: analisisDe(tx, p.id),
          otro: analisisDe(tx, otro.id),
          usuarioId: u.id,
          programaId: p.id,
        });
      });
    }

    it('registra quién, cuándo y de cuánto a cuánto cambió cada campo', async () => {
      const { historial, antesDeGuardar } = await conUmbral(
        async ({ svc, usuarioId }) => {
          const antesDeGuardar = Date.now();
          await svc.guardarUmbral(
            'h2s',
            { ...H2S, limiteSuperior: 8, evacuacion: 12 },
            usuarioId,
            '10.0.0.7',
          );
          return {
            historial: await svc.historialUmbral('H2S'),
            antesDeGuardar,
          };
        },
      );
      expect(historial).toHaveLength(1);
      const [cambio] = historial;
      expect(cambio.usuario).toBe('Ingeniero QA');
      // La fecha es la de la base (now() de la transacción): basta con que no
      // sea anterior al minuto en que empezó el caso.
      expect(new Date(cambio.fecha).getTime()).toBeGreaterThan(
        antesDeGuardar - 60_000,
      );
      expect(cambio.cambios).toEqual([
        { campo: 'limiteSuperior', antes: 10, despues: 8 },
        { campo: 'evacuacion', antes: 15, despues: 12 },
      ]);
    });

    it('guardar sin cambiar nada no deja registro', async () => {
      const historial = await conUmbral(async ({ svc, usuarioId }) => {
        await svc.guardarUmbral('H2S', H2S, usuarioId);
        return svc.historialUmbral('H2S');
      });
      expect(historial).toEqual([]);
    });

    it('cada guardado con cambios es un registro aparte', async () => {
      const historial = await conUmbral(async ({ svc, usuarioId }) => {
        await svc.guardarUmbral('H2S', { ...H2S, twa: 5 }, usuarioId);
        await svc.guardarUmbral('H2S', { ...H2S, twa: 6 }, usuarioId);
        return svc.historialUmbral('H2S');
      });
      // Dentro de una transacción now() no avanza, así que las dos filas
      // empatan en fecha: se comparan sin orden.
      expect(historial.map((h) => h.cambios)).toEqual(
        expect.arrayContaining([
          [{ campo: 'twa', antes: 10, despues: 5 }],
          [{ campo: 'twa', antes: 5, despues: 6 }],
        ]),
      );
      expect(historial).toHaveLength(2);
    });

    it('el registro no se puede corregir ni borrar después', async () => {
      const intentos = await conUmbral(async ({ tx, svc, usuarioId }) => {
        await svc.guardarUmbral('H2S', { ...H2S, twa: 5 }, usuarioId);
        const intento = (q: ReturnType<typeof sql>) =>
          tx
            .transaction((sp) => sp.execute(q))
            .then(
              () => 'permitido',
              (e: { cause?: { message?: string } }) => e.cause?.message ?? '',
            );
        return [
          await intento(sql`
            UPDATE auditoria_acciones SET usuario_id = NULL
            WHERE accion = 'gas_umbral.actualizar' AND usuario_id = ${usuarioId}
          `),
          await intento(sql`
            DELETE FROM auditoria_acciones
            WHERE accion = 'gas_umbral.actualizar' AND usuario_id = ${usuarioId}
          `),
        ];
      });
      for (const m of intentos) expect(m).toMatch(/inmutable/);
    });

    it('los límites del equipo no cambian y otro programa no ve el historial', async () => {
      const { equipo, historialOtro } = await conUmbral(
        async ({ tx, svc, otro, usuarioId, programaId }) => {
          await svc.guardarUmbral('H2S', { ...H2S, stel: 9 }, usuarioId);
          const [fila] = filas<{ limite_superior_equipo: string }>(
            await tx.execute(sql`
              SELECT limite_superior_equipo FROM gas_umbrales u
              JOIN auditoria_acciones a ON a.registro_id = u.id
              WHERE a.accion = 'gas_umbral.actualizar' AND u.programa_id = ${programaId}
            `),
          );
          return {
            equipo: Number(fila.limite_superior_equipo),
            historialOtro: await otro.historialUmbral('H2S'),
          };
        },
      );
      expect(equipo).toBe(20);
      expect(historialOtro).toEqual([]);
    });
  });

  describe('CP-049 · el personal de una cuenta queda en su programa (HT-08)', () => {
    /** Alta de un monitorista por la misma vía que la pantalla de usuarios. */
    const alta = (svc: UsuariosService, codigo: string, dni: string) =>
      svc.crear(
        {
          apellidos: 'Invitado',
          nombres: 'QA',
          email: `qa-${randomUUID()}@sigma.test`,
          contrasena: 'Qa-prueba-0001',
          rol: 'monitorista',
          programa: codigo,
          dni,
        },
        LLAMADA_INTERNA,
      );

    /** Un DNI que no existe en la base: 15 dígitos al azar. */
    const dniNuevo = () =>
      `9${Array.from({ length: 14 }, () => Math.floor(Math.random() * 10)).join('')}`;

    it('la ficha que nace con el alta es del programa de la cuenta', async () => {
      const { origen, programaId } = await enTransaccion(async (tx) => {
        const demo = await programa(tx, 'QA demo');
        const dni = dniNuevo();
        await alta(usuariosDe(tx), demo.codigo, dni);
        const [ficha] = filas<{ programa_origen_id: string | null }>(
          await tx.execute(
            sql`SELECT programa_origen_id FROM personal WHERE dni = ${dni}`,
          ),
        );
        return { origen: ficha.programa_origen_id, programaId: demo.id };
      });
      expect(origen).toBe(programaId);
    });

    it('no enlaza por DNI a un trabajador de otro programa', async () => {
      const resultado = await enTransaccion(async (tx) => {
        const real = await programa(tx, 'QA programa real');
        const demo = await programa(tx, 'QA demo');
        const dni = dniNuevo();
        const [original] = filas<{ id: string }>(await tx.execute(sql`
          INSERT INTO personal (dni, nombres, apellidos, programa_origen_id)
          VALUES (${dni}, 'Trabajador', 'Real', ${real.id})
          RETURNING id
        `));
        const cuenta = await alta(usuariosDe(tx), demo.codigo, dni);
        const fichas = filas<{ id: string; programa_origen_id: string }>(
          await tx.execute(sql`SELECT id, programa_origen_id FROM personal WHERE dni=${dni}`),
        );
        return { original: original.id, cuenta: cuenta.personalId, fichas, real: real.id, demo: demo.id };
      });
      // HT-20 admite el mismo DNI en organizaciones distintas, con fichas
      // independientes: el alta nunca reutiliza la ficha del otro programa.
      expect(resultado.cuenta).not.toBe(resultado.original);
      expect(resultado.fichas).toHaveLength(2);
      expect(resultado.fichas).toEqual(expect.arrayContaining([
        { id: resultado.original, programa_origen_id: resultado.real },
        { id: resultado.cuenta, programa_origen_id: resultado.demo },
      ]));
    });

    it('sí enlaza a un trabajador del mismo programa', async () => {
      const { enlazado, fichaId } = await enTransaccion(async (tx) => {
        const p = await programa(tx, 'QA programa');
        const dni = dniNuevo();
        const [ficha] = filas<{ id: string }>(
          await tx.execute(sql`
            INSERT INTO personal (dni, nombres, apellidos, programa_origen_id)
            VALUES (${dni}, 'Trabajador', 'Propio', ${p.id})
            RETURNING id
          `),
        );
        const cuenta = await alta(usuariosDe(tx), p.codigo, dni);
        return { enlazado: cuenta.personalId, fichaId: ficha.id };
      });
      expect(enlazado).toBe(fichaId);
    });
  });

  describe('CP-050 · los procesos automáticos no tocan otros programas (HT-11)', () => {
    it('al arrancar no reescribe las lecturas que ya estaban marcadas', async () => {
      const { reescritas, marcadas, segundaVez, nuevaQueda } =
        await enTransaccion(async (tx) => {
          const p = await programa(tx, 'QA arranque');
          const [imp] = filas<{ id: string }>(
            await tx.execute(sql`
              INSERT INTO gas_importaciones (programa_id, nombre_archivo)
              VALUES (${p.id}, 'qa-arranque.xlsx') RETURNING id
            `),
          );
          // `hash` es character(40): la base lo devuelve relleno hasta 40.
          const h = (s: string) =>
            `qa-arr-${p.id.slice(0, 8)}-${s}`.padEnd(40, 'x');
          // Base en 0 ppm, el bump a las 06:30 y su cola, que no vuelve a la
          // base dentro de los 5 minutos. «vieja» ya la marcó un arranque
          // anterior; «nueva» todavía no.
          const lecturas: [string, number, boolean, string | null][] = [
            ['2026-08-24 06:25:00', 0, false, null],
            ['2026-08-24 06:30:00', 50, true, 'Gas bump'],
            ['2026-08-24 06:31:00', 30, true, null],
            ['2026-08-24 06:32:00', 20, false, null],
          ];
          const nombres = ['base', 'bump', 'vieja', 'nueva'];
          for (const [i, [t, v, prueba, evento]] of lecturas.entries()) {
            await tx.execute(sql`
              INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, fecha_local,
                                        valor, unidad, es_prueba, evento, hash)
              VALUES (${p.id}, ${imp.id}, 'H2S', 'QA-ARRANQUE', ${t}::timestamp,
                      ${v}, 'ppm', ${prueba}, ${evento}, ${h(nombres[i])})
            `);
          }
          // Lo mismo que hace `onApplicationBootstrap`: sin programa ni equipos.
          // HT-09: vive en el servicio de importación.
          const svc = new ImportacionGasesService(tx as never);
          const primera = await svc.marcarColaDeBump(null, null);
          const segunda = await svc.marcarColaDeBump(null, null);
          const [estado] = filas<{ nueva: boolean }>(
            await tx.execute(sql`
              SELECT es_prueba AS nueva FROM gas_lecturas WHERE hash = ${h('nueva')}
            `),
          );
          return {
            reescritas: primera.has(h('vieja')),
            marcadas: primera.has(h('nueva')),
            segundaVez: [h('vieja'), h('nueva')].filter((x) => segunda.has(x)),
            nuevaQueda: estado.nueva,
          };
        });
      expect(marcadas).toBe(true);
      expect(nuevaQueda).toBe(true);
      expect(reescritas).toBe(false);
      // Idempotente: el segundo arranque no toca ninguna de las dos.
      expect(segundaVez).toEqual([]);
    });

    it('ya no hay crons de EMOs, ausencias ni correo de calibración', () => {
      const src = join(__dirname, '..', '..');
      const archivos: string[] = [];
      const recorrer = (dir: string) => {
        for (const n of readdirSync(dir)) {
          const r = join(dir, n);
          if (statSync(r).isDirectory()) recorrer(r);
          else if (r.endsWith('.ts') && !r.endsWith('.spec.ts'))
            archivos.push(r);
        }
      };
      recorrer(src);
      const programados = archivos
        .filter((f) =>
          /@(Cron|Interval|Timeout)\(/.test(readFileSync(f, 'utf8')),
        )
        .map((f) => f.slice(src.length + 1).replace(/\\/g, '/'));
      // La retención HU-SA65 se ejecuta por programa y solo con reglas activas;
      // el otro cron vence el modo híbrido de cada cuenta. HU-40 (e3fc68cf)
      // añade el despacho de notificaciones y su revisión diaria de calibración:
      // los avisos los configura cada organización y se recorren de a una.
      expect(programados).toEqual([
        'modules/notificaciones-organizacion/notificaciones.service.ts',
        'modules/retencion/retencion.service.ts',
        'modules/usuarios/equipo-trabajo-expiracion.cron.ts',
      ]);
      const notificaciones = readFileSync(
        join(src, 'modules/notificaciones-organizacion/notificaciones.service.ts'),
        'utf8',
      );
      // HT-11: ningún cron trabaja fuera del tenant que recorre.
      expect(notificaciones).toMatch(
        /for \(const \{ id \} of await this\.organizacionesActivas\(\)\)[\s\S]{0,80}comoTenant\(id,/,
      );
      expect(notificaciones).toMatch(/programaId: tenant\.id/);
      for (const retirado of [
        'modules/emos-sync/jobs/emos-sync.job.ts',
        'modules/equipos/jobs/calibracion-alert.job.ts',
        'modules/push-notifications/ausencias-tempranas.cron.ts',
      ]) {
        expect(existsSync(join(src, retirado))).toBe(false);
      }
    });
  });
});
