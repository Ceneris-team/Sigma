/**
 * SIG-822 · HU-16 «Configurar límites de SIGMA»: validación de los criterios
 * de aceptación, los flujos y los errores.
 *
 *   1. Editar alarma baja, alarma alta (evacuación), margen de aviso, STEL, TWA
 *      y umbral de cambio los guarda para el gas en el programa.
 *   2. Un límite inferior mayor o igual al superior se impide con un mensaje.
 *   3. La primera importación de un gas siembra los valores del SSOst0026
 *      §6.1.5.A con su fuente.
 *
 * El servicio es el de producción y el SQL corre contra PostgreSQL, dentro de
 * una transacción que SIEMPRE se deshace (programas de usar y tirar). Las
 * lecturas entran por `importarLote`, como en la pantalla.
 *
 * SIG:DEF-02 y SIG:DEF-03 (límites incoherentes) se corrigieron el 23/10: sus
 * pruebas pasaron de `it.failing` a `it`.
 *
 * Sin DATABASE_URL las pruebas quedan omitidas, no aprobadas.
 */
import { randomUUID } from 'node:crypto';
import { ValidationPipe } from '@nestjs/common';
import * as dotenv from 'dotenv';
import * as ExcelJS from 'exceljs';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';
import { programaContextoStorage } from '../../common/programa-contexto';
import {
  AnalisisDatosService,
  type GuardarUmbralInput,
} from './analisis-datos.service';
import { GuardarUmbralGasDto } from './dto/guardar-umbral-gas.dto';
import { FUENTE_O2 } from './umbrales/normas-gases.catalogo';

dotenv.config({ quiet: true });

const hayBase = !!process.env.DATABASE_URL;
const describeBase = hayBase ? describe : describe.skip;
if (!hayBase) {
  console.warn('SIG-822: HU-16 omitida sin DATABASE_URL, no aprobada.');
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

// ── Un export largo con tres gases ──────────────────────────────────────────

const EQUIPO = '3571044063';
const detectores = [{ clave: `blackline:${EQUIPO}`, registrar: true }];

function importarEnPrograma(
  svc: AnalisisDatosService,
  programaId: string,
  archivos: Awaited<ReturnType<typeof exportLargo>>,
) {
  return programaContextoStorage.run(
    { id: programaId, codigo: 'MINSUR', esDemo: false, plantillaCodigo: null },
    () => svc.importarLote(archivos, null, false, detectores),
  );
}
const GASES: Array<[string, string, number]> = [
  ['O2', '%vol', 20.9],
  ['H2S', 'ppm', 0.4],
  ['CO', 'ppm', 3],
];

const t = (i: number) => `2026-08-24 06:${String(i * 5).padStart(2, '0')}:00`;

async function libro(
  encabezado: string[],
  filas: unknown[][],
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Export');
  ws.addRow(encabezado);
  filas.forEach((f) => ws.addRow(f));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/**
 * Los tres exports obligatorios de Blackline. El STEL trae los tres gases; el
 * Device Log y el Device Report solo el O₂: bastan para que el equipo se
 * considere completo.
 */
async function exportLargo(
  h2s?: number[],
): Promise<Array<{ buffer: Buffer; nombreArchivo: string }>> {
  const seis = [0, 1, 2, 3, 4, 5];
  const stel = await libro(
    [
      'Date/Time',
      'Device ID',
      'Sensor Type',
      'Sensor Reading',
      'Peak Reading',
      'STEL Reading',
      'TWA Reading',
      'Sensor Units',
    ],
    seis.flatMap((i) =>
      GASES.map(([gas, unidad, v]) => [
        t(i),
        EQUIPO,
        gas,
        gas === 'H2S' ? (h2s?.[i] ?? v) : v,
        '',
        0.1,
        0.1,
        unidad,
      ]),
    ),
  );
  const log = await libro(
    [
      'Date/Time',
      'Event Type',
      'Device ID',
      'Sensor 1 Type',
      'Sensor 1 Reading',
      'Sensor 1 Unit',
    ],
    seis.map((i) => [t(i), 'Location', EQUIPO, 'O2', 20.9, '%vol']),
  );
  const informe = await libro(
    [
      'User_DateTime',
      'Event_Type',
      'Unit_ID',
      'Sensor_1_Gas',
      'Sensor_1_Reading',
      'Sensor_1_Unit',
    ],
    seis.map((i) => [t(i), 'Location', EQUIPO, 'O2', 20.9, 'vol']),
  );
  return [
    { buffer: stel, nombreArchivo: 'STEL.xlsx' },
    { buffer: log, nombreArchivo: 'DeviceLog.xlsx' },
    { buffer: informe, nombreArchivo: `DATA ${EQUIPO}.xlsx` },
  ];
}

// ── Harness: programas vacíos dentro de una transacción que se deshace ──────

class Deshacer<T> extends Error {
  constructor(readonly salida: T) {
    super('rollback de la prueba de QA');
  }
}
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const servicioDe = (tx: Tx, programaId: string): AnalisisDatosService =>
  Object.assign(
    Object.create(AnalisisDatosService.prototype) as AnalisisDatosService,
    { db: tx, programaId: () => Promise.resolve(programaId) },
  );

interface Entorno {
  svc: AnalisisDatosService;
  otro: AnalisisDatosService;
  tx: Tx;
  programaId: string;
  otroId: string;
  usuarioId: string;
  umbral: (programa: string, gas: string) => Promise<Fila>;
}
interface Fila {
  limite_inferior: number | null;
  limite_superior: number | null;
  evacuacion: number | null;
  holgura: number | null;
  stel: number | null;
  twa: number | null;
  umbral_cambio: number;
  fuente_norma: string | null;
  limite_superior_equipo: number | null;
}

/** Dos programas con la jornada ya importada en cada uno. */
async function enDosProgramas<T>(
  fn: (e: Entorno) => Promise<T>,
  importar = true,
): Promise<T> {
  try {
    await db.transaction(async (tx) => {
      const crear = async () => {
        const [p] = (await tx.execute(sql`
          INSERT INTO programas (nombre, codigo, norma_gases)
          VALUES ('QA HU-16', ${`QA-H16-${randomUUID().slice(0, 8)}`}, 'SSOst0026 6.1.5.A')
          RETURNING id`)) as unknown as { id: string }[];
        return p.id;
      };
      const programaId = await crear();
      const otroId = await crear();
      // SS-14 / DEF-39: actor real y auditable; todo se revierte con la fixture.
      const [rol] = await tx.execute(sql`
        INSERT INTO roles (nombre, etiqueta)
        VALUES (${`ss14_${randomUUID().replace(/-/g, '')}`}, 'Actor SS-14') RETURNING id
      `);
      const [actor] = await tx.execute(sql`
        INSERT INTO usuarios (rol_id, programa_id, nombres, apellidos, email, password_hash)
        VALUES (${rol.id}, ${programaId}, 'Actor', 'SS14', ${`ss14-${randomUUID()}@sigma.test`}, 'inutilizable-prueba')
        RETURNING id
      `);
      const usuarioId = actor.id as string;
      const svc = servicioDe(tx, programaId);
      const otro = servicioDe(tx, otroId);
      if (importar) {
        await importarEnPrograma(svc, programaId, await exportLargo());
        await importarEnPrograma(otro, otroId, await exportLargo());
      }
      const umbral = async (programa: string, gas: string) => {
        const [f] = (await tx.execute(sql`
          SELECT limite_inferior::float8 AS limite_inferior,
                 limite_superior::float8 AS limite_superior,
                 evacuacion::float8 AS evacuacion, holgura::float8 AS holgura,
                 stel::float8 AS stel, twa::float8 AS twa,
                 umbral_cambio::float8 AS umbral_cambio, fuente_norma,
                 limite_superior_equipo::float8 AS limite_superior_equipo
          FROM gas_umbrales WHERE programa_id = ${programa} AND gas = ${gas}
        `)) as unknown as Fila[];
        return f;
      };
      throw new Deshacer(
        await fn({ svc, otro, tx, programaId, otroId, usuarioId, umbral }),
      );
    });
  } catch (e) {
    if (e instanceof Deshacer) return e.salida as T;
    throw e;
  }
  throw new Error('la transacción hizo COMMIT: no debería llegar aquí');
}

const H2S_NORMA: GuardarUmbralInput = {
  limiteInferior: null,
  limiteSuperior: 10,
  evacuacion: 15,
  holgura: null,
  stel: 15,
  twa: 10,
  umbralCambio: 1,
};
const validar = (cuerpo: unknown) =>
  new ValidationPipe({ transform: true }).transform(cuerpo, {
    type: 'body',
    metatype: GuardarUmbralGasDto,
  });

// El describe raíz no nombra ningún caso: cada hijo nombra uno solo.
describeBase('QA · HU-16 configurar límites de SIGMA', () => {
  jest.setTimeout(60_000);

  describe('CP-HU16-01 · criterio 1: editar los siete límites los guarda para el gas', () => {
    it('alarma baja, alta, margen, STEL, TWA y umbral de cambio quedan en la base y en la respuesta', async () => {
      const nuevo: GuardarUmbralInput = {
        limiteInferior: 1,
        limiteSuperior: 8,
        evacuacion: 12,
        holgura: 2,
        stel: 9,
        twa: 5,
        umbralCambio: 3,
      };
      const { respuesta, fila } = await enDosProgramas(async (e) => {
        const respuesta = await e.svc.guardarUmbral('H2S', nuevo, e.usuarioId);
        const [auditoria] = await e.tx.execute(sql`
          SELECT usuario_id, created_at FROM auditoria_acciones
          WHERE accion = 'gas_umbral.actualizar' AND usuario_id = ${e.usuarioId}
        `);
        expect(auditoria.usuario_id).toBe(e.usuarioId);
        expect(auditoria.created_at).toBeDefined();
        return { respuesta, fila: await e.umbral(e.programaId, 'H2S') };
      });
      expect(fila).toMatchObject({
        limite_inferior: 1,
        limite_superior: 8,
        evacuacion: 12,
        holgura: 2,
        stel: 9,
        twa: 5,
        umbral_cambio: 3,
      });
      expect(respuesta).toMatchObject(nuevo);
    });

    it('un gas se edita solo en su programa: el otro programa conserva el estándar', async () => {
      const { propio, ajeno } = await enDosProgramas(async (e) => {
        await e.svc.guardarUmbral('H2S', { ...H2S_NORMA, twa: 5 }, e.usuarioId);
        return {
          propio: await e.umbral(e.programaId, 'H2S'),
          ajeno: await e.umbral(e.otroId, 'H2S'),
        };
      });
      expect(propio.twa).toBe(5);
      expect(ajeno.twa).toBe(10);
      expect(ajeno.fuente_norma).toBe('SSOst0026 6.1.5.A');
    });

    it('un gas se edita solo en su fila: los otros gases del programa no cambian', async () => {
      const { o2, co } = await enDosProgramas(async (e) => {
        await e.svc.guardarUmbral('H2S', { ...H2S_NORMA, twa: 5 }, e.usuarioId);
        return {
          o2: await e.umbral(e.programaId, 'O2'),
          co: await e.umbral(e.programaId, 'CO'),
        };
      });
      expect(o2).toMatchObject({
        limite_inferior: 19.5,
        limite_superior: 23.5,
      });
      expect(co).toMatchObject({ limite_superior: 25, evacuacion: 50 });
    });

    it('vaciar un campo opcional (margen de aviso, STEL, TWA) lo guarda como «sin límite»', async () => {
      const fila = await enDosProgramas(async (e) => {
        await e.svc.guardarUmbral(
          'H2S',
          {
            ...H2S_NORMA,
            holgura: null,
            stel: null,
            twa: null,
          },
          e.usuarioId,
        );
        return e.umbral(e.programaId, 'H2S');
      });
      expect(fila).toMatchObject({ holgura: null, stel: null, twa: null });
      expect(fila.limite_superior).toBe(10);
    });

    it('guardar no toca los límites que trae el equipo', async () => {
      const antes = await enDosProgramas(async (e) => {
        const a = await e.umbral(e.programaId, 'H2S');
        await e.svc.guardarUmbral(
          'H2S',
          { ...H2S_NORMA, limiteSuperior: 9 },
          e.usuarioId,
        );
        const d = await e.umbral(e.programaId, 'H2S');
        return [a.limite_superior_equipo, d.limite_superior_equipo];
      });
      expect(antes[0]).toBe(antes[1]);
    });

    it('un gas nuevo sin unidad responde 400 con un mensaje claro y no escribe nada', async () => {
      await enDosProgramas(async (e) => {
        await expect(
          e.svc.guardarUmbral('NH3', H2S_NORMA, e.usuarioId),
        ).rejects.toMatchObject({
          status: 400,
          message: 'Indica la unidad del gas para registrarlo en el catálogo.',
        });
        const [n] = (await e.tx.execute(
          sql`SELECT COUNT(*)::int AS n FROM gas_umbrales WHERE programa_id = ${e.programaId} AND gas = 'NH3'`,
        )) as unknown as { n: number }[];
        expect(n.n).toBe(0);
        const [auditoria] = await e.tx.execute(sql`
          SELECT COUNT(*)::int AS n FROM auditoria_acciones
          WHERE accion = 'gas_umbral.actualizar' AND usuario_id = ${e.usuarioId}
        `);
        expect(auditoria.n).toBe(0);
      });
    });

    it('el gas se acepta en minúsculas y con espacios', async () => {
      const fila = await enDosProgramas(async (e) => {
        await e.svc.guardarUmbral(
          '  h2s ',
          { ...H2S_NORMA, twa: 6 },
          e.usuarioId,
        );
        return e.umbral(e.programaId, 'H2S');
      });
      expect(fila.twa).toBe(6);
    });
  });

  describe('CP-HU16-02 · errores de formato del cuerpo', () => {
    it('sin umbral de cambio se rechaza con 400', async () => {
      await expect(validar({ limiteSuperior: 10 })).rejects.toMatchObject({
        status: 400,
      });
    });
    it('un umbral de cambio negativo se rechaza con 400', async () => {
      await expect(validar({ umbralCambio: -1 })).rejects.toMatchObject({
        status: 400,
      });
    });
    it('un límite que no es número se rechaza con 400', async () => {
      await expect(
        validar({ umbralCambio: 1, limiteSuperior: 'diez' }),
      ).rejects.toMatchObject({ status: 400 });
    });
    it('un límite NaN o infinito no pasa (la pantalla lo detiene antes: «deben ser números»)', async () => {
      await expect(
        validar({ umbralCambio: 1, twa: Infinity }),
      ).rejects.toMatchObject({ status: 400 });
    });
    it('umbral de cambio 0 y campos en null son válidos', async () => {
      await expect(
        validar({ umbralCambio: 0, limiteInferior: null, twa: null }),
      ).resolves.toBeDefined();
    });
  });

  describe('CP-HU16-03 · criterio 2: inferior ≥ superior se impide con un mensaje', () => {
    // SIG:DEF-02 (corregido): el servicio rechaza con 400 los límites incoherentes.
    const intenta = (valores: Partial<GuardarUmbralInput>) =>
      enDosProgramas(async (e) => {
        const base = await e.umbral(e.programaId, 'O2');
        let error: unknown = null;
        try {
          await e.svc.guardarUmbral(
            'O2',
            {
              limiteInferior: 19.5,
              limiteSuperior: 23.5,
              evacuacion: null,
              holgura: null,
              stel: null,
              twa: null,
              umbralCambio: 0.5,
              ...valores,
            },
            e.usuarioId,
          );
        } catch (err) {
          error = err;
        }
        return { error, base, despues: await e.umbral(e.programaId, 'O2') };
      });

    it('control: un par coherente (19.5 < 23.5) sí se guarda', async () => {
      const { error } = await intenta({});
      expect(error).toBeNull();
    });

    it('inferior mayor que superior (25 > 22.5) se rechaza con 400 y un mensaje', async () => {
      const { error, base, despues } = await intenta({
        limiteInferior: 25,
        limiteSuperior: 22.5,
      });
      expect(error).toMatchObject({ status: 400 });
      expect(despues).toEqual(base);
    });

    it('inferior igual a superior (20 = 20) se rechaza con 400', async () => {
      const { error } = await intenta({
        limiteInferior: 20,
        limiteSuperior: 20,
      });
      expect(error).toMatchObject({ status: 400 });
    });
  });

  describe('CP-HU16-04 · alarma baja (acción) menor que alarma alta (evacuación)', () => {
    // SIG:DEF-03 (corregido), la segunda regla de coherencia que la
    // conversación de la HU deja sin validar (28/09).
    const intenta = (valores: Partial<GuardarUmbralInput>) =>
      enDosProgramas(async (e) => {
        let error: unknown = null;
        try {
          await e.svc.guardarUmbral(
            'H2S',
            { ...H2S_NORMA, ...valores },
            e.usuarioId,
          );
        } catch (err) {
          error = err;
        }
        return { error, fila: await e.umbral(e.programaId, 'H2S') };
      });

    it('control: acción 10 < evacuación 15 se guarda', async () => {
      const { error } = await intenta({});
      expect(error).toBeNull();
    });

    it('acción 20 mayor que evacuación 15 se rechaza con 400', async () => {
      const { error } = await intenta({
        limiteSuperior: 20,
        evacuacion: 15,
      });
      expect(error).toMatchObject({ status: 400 });
    });

    it('acción igual a evacuación (15 = 15) se rechaza con 400', async () => {
      const { error } = await intenta({
        limiteSuperior: 15,
        evacuacion: 15,
      });
      expect(error).toMatchObject({ status: 400 });
    });
  });

  describe('CP-HU16-05 · criterio 3: la primera importación siembra el SSOst0026 con su fuente', () => {
    it('O₂, H₂S y CO nacen con los valores de la tabla §6.1.5.A y su cita', async () => {
      const filas = await enDosProgramas(async (e) => ({
        o2: await e.umbral(e.programaId, 'O2'),
        h2s: await e.umbral(e.programaId, 'H2S'),
        co: await e.umbral(e.programaId, 'CO'),
      }));
      expect(filas.o2).toMatchObject({
        limite_inferior: 19.5,
        limite_superior: 23.5,
        evacuacion: null,
        umbral_cambio: 0.5,
        fuente_norma: FUENTE_O2,
      });
      expect(filas.h2s).toMatchObject({
        limite_inferior: null,
        limite_superior: 10,
        evacuacion: 15,
        stel: 15,
        twa: 10,
        umbral_cambio: 1,
        fuente_norma: 'SSOst0026 6.1.5.A',
      });
      expect(filas.co).toMatchObject({
        limite_superior: 25,
        evacuacion: 50,
        twa: 25,
        fuente_norma: 'SSOst0026 6.1.5.A',
      });
    });

    it('cada programa se siembra por separado', async () => {
      const { a, b } = await enDosProgramas(async (e) => ({
        a: await e.umbral(e.programaId, 'H2S'),
        b: await e.umbral(e.otroId, 'H2S'),
      }));
      expect(a.fuente_norma).toBe('SSOst0026 6.1.5.A');
      expect(b.fuente_norma).toBe('SSOst0026 6.1.5.A');
    });

    it('volver a importar no pisa lo que la persona editó', async () => {
      const fila = await enDosProgramas(async (e) => {
        await e.svc.guardarUmbral('H2S', { ...H2S_NORMA, twa: 5 }, e.usuarioId);
        await importarEnPrograma(e.svc, e.programaId, await exportLargo());
        return e.umbral(e.programaId, 'H2S');
      });
      expect(fila.twa).toBe(5);
    });

    it('editar un valor retira la cita y copiar el estándar permite declararla de nuevo', async () => {
      const { editado, restituido } = await enDosProgramas(async (e) => {
        await e.svc.guardarUmbral('H2S', { ...H2S_NORMA, twa: 5 }, e.usuarioId);
        const editado = await e.umbral(e.programaId, 'H2S');
        await e.svc.guardarUmbral(
          'H2S',
          {
            ...H2S_NORMA,
            fuenteNorma: 'SSOst0026 6.1.5.A',
          },
          e.usuarioId,
        );
        return { editado, restituido: await e.umbral(e.programaId, 'H2S') };
      });
      expect(editado.fuente_norma).toBeNull();
      expect(restituido.fuente_norma).toBe('SSOst0026 6.1.5.A');
    });

    it('la respuesta distingue una fuente propia de la referencia SSOst0026', async () => {
      const respuesta = await enDosProgramas((e) =>
        e.svc.guardarUmbral(
          'H2S',
          {
            ...H2S_NORMA,
            twa: 5,
            evacuacion: 30,
            fuenteNorma: 'Procedimiento interno',
          },
          e.usuarioId,
        ),
      );
      expect(respuesta.fuenteNorma).toBe('Procedimiento interno');
      expect(respuesta.norma).toBeNull();
    });
  });

  describe('CP-HU16-07 · SIG-774: los límites configurados se aplican a lo que se evalúa', () => {
    // H₂S de 06:00 a 06:25, cada 5 min: 2, 12, 17, 12, 3 y 2 ppm. Con el
    // estándar (10 / 15) hay alarma; con límites más altos no, y con más
    // bajos sí y con otro nivel.
    const H2S = [2, 12, 17, 12, 3, 2];
    const rango = {
      equipo: EQUIPO,
      gas: 'H2S',
      desde: '2026-08-24T06:00:00',
      hasta: '2026-08-24T07:00:00',
    };
    const serieDe = {
      equipo: EQUIPO,
      gas: 'H2S',
      desde: '2026-08-24',
      hasta: '2026-08-24',
    };
    const conJornada = <T>(fn: (e: Entorno) => Promise<T>) =>
      enDosProgramas(async (e) => {
        await importarEnPrograma(e.svc, e.programaId, await exportLargo(H2S));
        await importarEnPrograma(e.otro, e.otroId, await exportLargo(H2S));
        return fn(e);
      }, false);

    it('con el estándar (10 / 15) el rango tiene alarmas y nombra esos límites', async () => {
      const r = await conJornada((e) => e.svc.alarmasRango(rango));
      expect(r.alarmas.length).toBeGreaterThan(0);
      expect(r.limites[0]).toMatchObject({
        gas: 'H2S',
        limiteSuperior: 10,
        evacuacion: 15,
      });
      expect(new Set(r.alarmas.map((a) => a.umbral))).toEqual(
        new Set([10, 15]),
      );
    });

    it('subir los límites (20 / 25) apaga las alarmas y la serie lleva los nuevos', async () => {
      const { r, s, est } = await conJornada(async (e) => {
        await e.svc.guardarUmbral(
          'H2S',
          {
            ...H2S_NORMA,
            limiteSuperior: 20,
            evacuacion: 25,
          },
          e.usuarioId,
        );
        return {
          r: await e.svc.alarmasRango(rango),
          s: await e.svc.serie(serieDe),
          est: await e.svc.estadoGases({
            equipo: EQUIPO,
            desde: '2026-08-24',
            hasta: '2026-08-24',
          }),
        };
      });
      expect(r.alarmas).toHaveLength(0);
      expect(r.limites[0]).toMatchObject({
        limiteSuperior: 20,
        evacuacion: 25,
      });
      expect(s.umbral).toMatchObject({ limiteSuperior: 20, evacuacion: 25 });
      expect(est.find((g) => g.gas === 'H2S')!.horasFuera).toBe(0);
    });

    it('bajar los límites (5 / 8) las alarmas citan los límites nuevos y ninguno de los anteriores', async () => {
      const r = await conJornada(async (e) => {
        await e.svc.guardarUmbral(
          'H2S',
          {
            ...H2S_NORMA,
            limiteSuperior: 5,
            evacuacion: 8,
          },
          e.usuarioId,
        );
        return e.svc.alarmasRango(rango);
      });
      const umbrales = r.alarmas.map((a) => a.umbral);
      expect(umbrales).toContain(8);
      expect(umbrales.every((u) => u === 5 || u === 8)).toBe(true);
      expect(r.alarmas.every((a) => a.pico >= 12)).toBe(true);
    });

    it('la hora fuera de límite de las tarjetas sale de los límites vigentes', async () => {
      const { antes, despues } = await conJornada(async (e) => {
        const f = () =>
          e.svc
            .estadoGases({
              equipo: EQUIPO,
              desde: '2026-08-24',
              hasta: '2026-08-24',
            })
            .then((x) => x.find((g) => g.gas === 'H2S')!.horasFuera);
        const antes = await f();
        await e.svc.guardarUmbral(
          'H2S',
          {
            ...H2S_NORMA,
            limiteSuperior: 20,
            evacuacion: 25,
          },
          e.usuarioId,
        );
        return { antes, despues: await f() };
      });
      expect(antes).toBe(1);
      expect(despues).toBe(0);
    });

    it('editar los límites de un programa no mueve las alarmas del otro', async () => {
      const r = await conJornada(async (e) => {
        await e.svc.guardarUmbral(
          'H2S',
          {
            ...H2S_NORMA,
            limiteSuperior: 20,
            evacuacion: 25,
          },
          e.usuarioId,
        );
        return e.otro.alarmasRango(rango);
      });
      expect(r.alarmas.length).toBeGreaterThan(0);
      expect(r.limites[0]).toMatchObject({
        limiteSuperior: 10,
        evacuacion: 15,
      });
    });

    it('los límites que trae el equipo no entran en la evaluación', async () => {
      const { s } = await conJornada(async (e) => {
        await e.tx.execute(
          sql`UPDATE gas_umbrales SET limite_superior_equipo = 1, limite_inferior_equipo = 99 WHERE programa_id = ${e.programaId} AND gas = 'H2S'`,
        );
        return { s: await e.svc.serie(serieDe) };
      });
      expect(s.umbral.limiteSuperior).toBe(10);
      expect(s.umbral.evacuacion).toBe(15);
    });
  });
});
