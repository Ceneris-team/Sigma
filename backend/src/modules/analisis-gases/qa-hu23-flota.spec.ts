/**
 * SIG-815 · HU-23 «Ver vista de flota con solo excepciones»: criterios de
 * aceptación, flujos y errores contra el esquema real (subtareas SIG-803 a
 * SIG-806).
 *
 *   CA-01. Una fila por equipo con alarmas, horas fuera de límite, jornadas
 *          sin registrar y estado de calibración.
 *   CA-02. Con «Solo excepciones», un equipo sin excepciones no aparece.
 *   CA-03. El clic lleva a su serie con los filtros aplicados (va en
 *          Playwright, `backend/qa/sigma/playwright_hu23/`).
 *
 * `flota-gases.spec.ts` prueba con tablas escritas a mano. Aquí el servicio es
 * el de producción y corre contra las tablas reales de PostgreSQL, dentro de
 * una transacción que SIEMPRE se deshace (programas de usar y tirar).
 *
 * Los títulos usan `CP-HU23-nn` y no `CP-nnn`: `qa-trazabilidad` lee el libro
 * de `minsur/`, donde esos números ya son otros casos. Equivalencia con el
 * libro de `sigma/`: CP-HU23-01 = CP-034 … CP-HU23-09 = CP-042, y
 * CP-HU23-13 = CP-046.
 *
 * Sin DATABASE_URL las pruebas de base quedan omitidas, no aprobadas.
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { BadRequestException } from '@nestjs/common';
import * as dotenv from 'dotenv';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { AnalisisDatosController } from './analisis-datos.controller';
import { AnalisisDatosService } from './analisis-datos.service';
import type { DetectorFlota } from './flota-gases';

dotenv.config({ quiet: true });

const hayBase = !!process.env.DATABASE_URL;
const describeBase = hayBase ? describe : describe.skip;
if (!hayBase) {
  console.warn('SIG-815: HU-23 omitida sin DATABASE_URL, no aprobada.');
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

class Deshacer<T> extends Error {
  constructor(readonly salida: T) {
    super('rollback de la prueba de QA');
  }
}
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const filasDe = <T>(r: unknown) => r as T[];

interface Entorno {
  tx: Tx;
  svc: AnalisisDatosService;
  otro: AnalisisDatosService;
  programaId: string;
  otroId: string;
  lectura: (
    equipo: string,
    t: string,
    valor?: number,
    gas?: string,
    p?: string,
    prueba?: boolean,
  ) => Promise<void>;
  /** Lecturas cada 5 minutos desde `inicio`, la cadencia real del detector. */
  tramo: (
    equipo: string,
    inicio: string,
    valores: number[],
    gas?: string,
  ) => Promise<void>;
  jornada: (equipo: string, fecha: string) => Promise<void>;
  inventario: (
    equipo: string,
    estado: string,
    fecha: string | null,
  ) => Promise<void>;
  catalogo: (serie: string, vence: string | null) => Promise<void>;
  /** Detector con lectura normal, jornada registrada y calibración vigente. */
  limpio: (equipo: string, estado?: string, fecha?: string) => Promise<void>;
  consultar: (
    solo?: boolean,
    desde?: string,
    hasta?: string,
  ) => ReturnType<AnalisisDatosService['flota']>;
}

// Se tipa aparte: `db` es privado y la intersección de Object.assign quedaría en `never`.
const servicioDe = (tx: Tx, programaId: string): AnalisisDatosService =>
  Object.assign(Object.create(AnalisisDatosService.prototype) as object, {
    db: tx,
    programaId: () => Promise.resolve(programaId),
  }) as unknown as AnalisisDatosService;

async function crearPrograma(tx: Tx) {
  const [p] = filasDe<{ id: string }>(
    await tx.execute(sql`
    INSERT INTO programas (nombre, codigo)
    VALUES ('QA HU-23', ${`QA-H23-${randomUUID().slice(0, 8)}`}) RETURNING id
  `),
  );
  const [imp] = filasDe<{ id: string }>(
    await tx.execute(sql`
    INSERT INTO gas_importaciones (programa_id, nombre_archivo)
    VALUES (${p.id}, 'qa-hu23.xlsx') RETURNING id
  `),
  );
  const [tipo] = filasDe<{ id: string }>(
    await tx.execute(sql`
    INSERT INTO tipos_equipo (nombre, programa_id) VALUES ('Detector QA', ${p.id}) RETURNING id
  `),
  );
  await tx.execute(sql`
    INSERT INTO gas_umbrales (programa_id, gas, unidad, limite_inferior, limite_superior, evacuacion, stel, twa, fuente_norma)
    VALUES (${p.id}, 'H2S', 'ppm', NULL, 10, 15, 15, 10, 'SSOst0026 6.1.5.A'),
           (${p.id}, 'O2', '%', 19.5, 23.5, NULL, NULL, NULL, 'SSOst0026 6.1.5.A')
  `);
  return { id: p.id, importacion: imp.id, tipo: tipo.id };
}

async function enFlota<T>(fn: (e: Entorno) => Promise<T>): Promise<T> {
  try {
    await db.transaction(async (tx) => {
      const a = await crearPrograma(tx);
      const b = await crearPrograma(tx);
      let n = 0;
      const lectura: Entorno['lectura'] = async (
        equipo,
        t,
        valor = 1,
        gas = 'H2S',
        p = a.id,
        prueba = false,
      ) => {
        const imp = p === a.id ? a.importacion : b.importacion;
        await tx.execute(sql`
          INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, fecha_local, valor, unidad, es_prueba, hash)
          VALUES (${p}, ${imp}, ${gas}, ${equipo}, ${t}::timestamp, ${valor}, ${gas === 'O2' ? '%' : 'ppm'}, ${prueba},
                  ${`qa23${String(n++).padStart(8, '0')}`})
        `);
      };
      const tramo: Entorno['tramo'] = async (
        equipo,
        inicio,
        valores,
        gas = 'H2S',
      ) => {
        const t0 = Date.parse(`${inicio.replace(' ', 'T')}:00Z`);
        for (const [i, v] of valores.entries()) {
          await lectura(
            equipo,
            new Date(t0 + i * 300_000)
              .toISOString()
              .slice(0, 19)
              .replace('T', ' '),
            v,
            gas,
          );
        }
      };
      const jornada: Entorno['jornada'] = async (equipo, fecha) => {
        await tx.execute(
          sql`INSERT INTO gas_registro_seguridad (programa_id, equipo, fecha) VALUES (${a.id}, ${equipo}, ${fecha}::date)`,
        );
      };
      const inventario: Entorno['inventario'] = async (
        equipo,
        estado,
        fecha,
      ) => {
        await tx.execute(sql`
          INSERT INTO equipos (tipo_equipo_id, numero_serie, estado_calibracion, fecha_proxima_calibracion, programa_id)
          VALUES (${a.tipo}, ${equipo}, ${estado}::estado_calibracion, ${fecha}::date, ${a.id})
        `);
      };
      const catalogo: Entorno['catalogo'] = async (serie, vence) => {
        await tx.execute(
          sql`INSERT INTO gas_detectores (programa_id, serie, fecha_vencimiento) VALUES (${a.id}, ${serie}, ${vence}::date)`,
        );
      };
      const limpio: Entorno['limpio'] = async (
        equipo,
        estado = 'vigente',
        fecha = '2026-12-31',
      ) => {
        await lectura(equipo, '2026-10-01 08:00');
        await jornada(equipo, '2026-10-01');
        await inventario(equipo, estado, fecha);
      };
      const svc = servicioDe(tx, a.id);
      throw new Deshacer(
        await fn({
          tx,
          svc,
          otro: servicioDe(tx, b.id),
          programaId: a.id,
          otroId: b.id,
          lectura,
          tramo,
          jornada,
          inventario,
          catalogo,
          limpio,
          consultar: (
            solo = false,
            desde = '2026-10-01',
            hasta = '2026-10-01',
          ) => svc.flota({ desde, hasta, soloExcepciones: solo }),
        }),
      );
    });
  } catch (e) {
    if (e instanceof Deshacer) return e.salida as T;
    throw e;
  }
  throw new Error('la transacción hizo COMMIT: no debería llegar aquí');
}

const fila = (equipos: DetectorFlota[], equipo: string) => {
  const d = equipos.find((e) => e.equipo === equipo);
  if (!d) throw new Error(`Falta ${equipo} en la flota`);
  return d;
};

describeBase('QA · HU-23 vista de flota sobre el esquema real', () => {
  describe('CP-HU23-01 · una fila por equipo con sus cuatro indicadores', () => {
    it('cada detector sale una vez, con alarmas, horas, jornadas y calibración', () =>
      enFlota(async (e) => {
        await e.limpio('D-LIMPIO');
        await e.tramo(
          'D-ALARMA',
          '2026-10-01 08:00',
          [12, 12, 12, 12, 12, 12, 12, 12, 12, 12],
        );
        await e.inventario('D-ALARMA', 'vigente', '2026-12-31');
        const r = await e.consultar();
        expect(r.totalEquipos).toBe(2);
        expect(r.equipos.map((d) => d.equipo)).toEqual([
          'D-ALARMA',
          'D-LIMPIO',
        ]);
        expect(fila(r.equipos, 'D-ALARMA')).toMatchObject({
          alarmas: 1,
          jornadasSinRegistrar: 1,
          estadoCalibracion: 'vigente',
          fechaProximaCalibracion: '2026-12-31',
          motivos: ['alarmas', 'fuera_limite', 'sin_registro'],
        });
        expect(fila(r.equipos, 'D-ALARMA').horasFueraLimite).toBeCloseTo(
          0.75,
          2,
        );
        expect(fila(r.equipos, 'D-LIMPIO')).toMatchObject({
          alarmas: 0,
          horasFueraLimite: 0,
          jornadasSinRegistrar: 0,
          motivos: [],
        });
      }));
    it('un detector con varios gases no duplica su fila y lista sus gases', () =>
      enFlota(async (e) => {
        await e.lectura('D-1', '2026-10-01 08:00', 1, 'H2S');
        await e.lectura('D-1', '2026-10-01 08:00', 21, 'O2');
        const r = await e.consultar();
        expect(r.equipos).toHaveLength(1);
        expect(r.equipos[0].gases).toEqual(['H2S', 'O2']);
      }));
  });

  describe('CP-HU23-02 · horas fuera de límite como unión de episodios', () => {
    it('dos gases simultáneos no multiplican el tiempo', () =>
      enFlota(async (e) => {
        // Cada alarma cierra con la lectura de vuelta: H₂S 08:00-08:15 y O₂ 08:05-08:20, el traslape cuenta una vez.
        await e.tramo('D-1', '2026-10-01 08:00', [12, 12, 12, 1, 1], 'H2S');
        await e.tramo('D-1', '2026-10-01 08:00', [21, 19, 19, 19, 21], 'O2');
        const [d] = (await e.consultar()).equipos;
        expect(d.alarmas).toBe(2);
        expect(d.horasFueraLimite).toBeCloseTo(20 / 60, 3);
      }));
    it('episodios separados suman su tiempo', () =>
      enFlota(async (e) => {
        await e.tramo('D-1', '2026-10-01 08:00', [12, 12, 12, 1]);
        await e.tramo('D-1', '2026-10-01 09:00', [12, 12, 12, 12, 12, 1]);
        const [d] = (await e.consultar()).equipos;
        expect(d.alarmas).toBe(2);
        expect(d.horasFueraLimite).toBeCloseTo(40 / 60, 3);
      }));
    it('una alarma sin duración medible cuenta y no inventa exposición', () =>
      enFlota(async (e) => {
        await e.lectura('D-1', '2026-10-01 08:00', 12);
        const [d] = (await e.consultar()).equipos;
        expect(d.alarmas).toBe(1);
        expect(d.motivos).toContain('alarmas');
      }));
  });

  describe('CP-HU23-03 · bordes del periodo', () => {
    it('recorta la alarma que cruza el inicio y la que cruza el fin', () =>
      enFlota(async (e) => {
        await e.tramo('D-INI', '2026-09-30 23:50', [12, 12, 12, 12, 12, 1]);
        await e.tramo('D-FIN', '2026-10-01 23:50', [12, 12, 12, 12, 12, 1]);
        const r = await e.consultar();
        expect(fila(r.equipos, 'D-INI').horasFueraLimite).toBeCloseTo(
          15 / 60,
          2,
        );
        expect(fila(r.equipos, 'D-FIN').horasFueraLimite).toBeCloseTo(
          10 / 60,
          2,
        );
      }));
    it('la última lectura del día final entra; la del día siguiente, no', () =>
      enFlota(async (e) => {
        await e.lectura('D-DENTRO', '2026-10-01 23:59:59');
        await e.lectura('D-FUERA', '2026-10-02 00:00:00');
        expect((await e.consultar()).equipos.map((d) => d.equipo)).toEqual([
          'D-DENTRO',
        ]);
      }));
    it('31 días se aceptan; 32 se rechazan', () =>
      enFlota(async (e) => {
        await expect(
          e.consultar(false, '2026-10-01', '2026-10-31'),
        ).resolves.toMatchObject({ desde: '2026-10-01' });
        await expect(
          e.consultar(false, '2026-10-01', '2026-11-01'),
        ).rejects.toBeInstanceOf(BadRequestException);
      }));
  });

  describe('CP-HU23-04 · jornadas sin registrar', () => {
    it('cuenta días con medición sin registro, una vez aunque haya varios gases', () =>
      enFlota(async (e) => {
        await e.lectura('D-1', '2026-10-01 08:00', 1, 'H2S');
        await e.lectura('D-1', '2026-10-01 08:00', 21, 'O2');
        await e.lectura('D-1', '2026-10-02 08:00');
        await e.lectura('D-1', '2026-10-04 08:00');
        await e.jornada('D-1', '2026-10-02');
        const [d] = (await e.consultar(false, '2026-10-01', '2026-10-05'))
          .equipos;
        expect(d.jornadasSinRegistrar).toBe(2);
      }));
    it('un registro de otro detector o de otro espacio no cubre la jornada', () =>
      enFlota(async (e) => {
        await e.lectura('D-1', '2026-10-01 08:00');
        await e.jornada('D-2', '2026-10-01');
        await e.tx.execute(
          sql`INSERT INTO gas_registro_seguridad (programa_id, equipo, fecha) VALUES (${e.otroId}, 'D-1', '2026-10-01')`,
        );
        expect((await e.consultar()).equipos[0].jornadasSinRegistrar).toBe(1);
      }));
  });

  describe('CP-HU23-05 · cada condición frente al filtro', () => {
    it.each([
      ['alarmas', 'alarmas'],
      ['jornada sin registro', 'sin_registro'],
      ['calibración vencida', 'calibracion_vencida'],
      ['sin certificado', 'sin_certificado'],
    ])('%s aparece con «Solo excepciones»', (_n, motivo) =>
      enFlota(async (e) => {
        await e.limpio('D-OK');
        const lleva = (m: string) => motivo === m;
        await e.lectura('D-X', '2026-10-01 08:00', lleva('alarmas') ? 12 : 1);
        if (!lleva('sin_registro')) await e.jornada('D-X', '2026-10-01');
        if (lleva('calibracion_vencida'))
          await e.inventario('D-X', 'vigente', '2026-09-30');
        else if (!lleva('sin_certificado'))
          await e.inventario('D-X', 'vigente', '2026-12-31');
        const r = await e.consultar(true);
        expect(r.equipos.map((d) => d.equipo)).toEqual(['D-X']);
        expect(r.equipos[0].motivos).toContain(motivo);
      }),
    );
    it('por vencer, solo, no es excepción y queda fuera del filtro', () =>
      enFlota(async (e) => {
        await e.limpio('D-PV', 'por_vencer', '2026-10-15');
        expect((await e.consultar(true)).equipos).toEqual([]);
        expect(
          fila((await e.consultar()).equipos, 'D-PV').estadoCalibracion,
        ).toBe('por_vencer');
      }));
    it('varias condiciones a la vez salen todas y el equipo una sola vez', () =>
      enFlota(async (e) => {
        await e.lectura('D-X', '2026-10-01 08:00', 12);
        await e.lectura('D-X', '2026-10-01 08:10', 1);
        await e.inventario('D-X', 'vigente', '2026-09-01');
        const r = await e.consultar(true);
        expect(r.equipos).toHaveLength(1);
        expect(r.equipos[0].motivos).toEqual([
          'alarmas',
          'fuera_limite',
          'sin_registro',
          'calibracion_vencida',
        ]);
      }));
  });

  describe('CP-HU23-06 · contadores con y sin filtro', () => {
    it('los contadores globales se conservan al filtrar', () =>
      enFlota(async (e) => {
        await e.limpio('D-OK');
        await e.lectura('D-MAL', '2026-10-01 08:00');
        const r = await e.consultar(true);
        expect(r).toMatchObject({ totalEquipos: 2, equiposConExcepciones: 1 });
        expect(r.equipos).toHaveLength(1);
      }));
    it('una flota sin excepciones filtrada queda vacía y conserva el total', () =>
      enFlota(async (e) => {
        await e.limpio('D-OK');
        expect(await e.consultar(true)).toMatchObject({
          totalEquipos: 1,
          equiposConExcepciones: 0,
          equipos: [],
        });
      }));
    it('un periodo sin mediciones devuelve cero', () =>
      enFlota(async (e) => {
        await e.limpio('D-OK');
        expect(
          await e.consultar(false, '2026-11-01', '2026-11-02'),
        ).toMatchObject({ totalEquipos: 0, equipos: [] });
      }));
  });

  describe('CP-HU23-07 · calibración según el último día del periodo', () => {
    it('vence el mismo último día: aún no está vencida', () =>
      enFlota(async (e) => {
        await e.lectura('D-1', '2026-10-01 08:00');
        await e.inventario('D-1', 'vigente', '2026-10-01');
        expect((await e.consultar()).equipos[0].estadoCalibracion).toBe(
          'por_vencer',
        );
      }));
    it('venció el día anterior al último: está vencida', () =>
      enFlota(async (e) => {
        await e.lectura('D-1', '2026-10-01 08:00');
        await e.inventario('D-1', 'vigente', '2026-09-30');
        expect((await e.consultar()).equipos[0].estadoCalibracion).toBe(
          'vencida',
        );
      }));
    it('el catálogo de detectores manda sobre el inventario e ignora mayúsculas y espacios', () =>
      enFlota(async (e) => {
        await e.limpio('D-Cat');
        await e.catalogo(' d-cat ', '2026-09-01');
        expect((await e.consultar(true)).equipos[0]).toMatchObject({
          equipo: 'D-Cat',
          estadoCalibracion: 'vencida',
          fechaProximaCalibracion: '2026-09-01',
        });
      }));
    it('en el catálogo sin fecha de vencimiento se muestra sin certificado', () =>
      enFlota(async (e) => {
        await e.limpio('D-Cat');
        await e.catalogo('D-Cat', null);
        expect((await e.consultar(true)).equipos[0]).toMatchObject({
          estadoCalibracion: 'sin_certificado',
        });
      }));
    it('OBS-16 · la serie del inventario coincide sin distinguir mayúsculas ni espacios exteriores', () =>
      enFlota(async (e) => {
        await e.lectura('d-min', '2026-10-01 08:00');
        await e.jornada('d-min', '2026-10-01');
        await e.inventario(' D-MIN ', 'vigente', '2026-12-31');
        expect((await e.consultar()).equipos).toEqual([
          expect.objectContaining({
            equipo: 'd-min',
            estadoCalibracion: 'vigente',
            motivos: [],
          }),
        ]);
        expect((await e.consultar(true)).equipos).toEqual([]);
      }));
    it('OBS-16 · con varias coincidencias devuelve una sola fila y prioriza la serie exacta', () =>
      enFlota(async (e) => {
        await e.limpio('d-min');
        await e.inventario('D-MIN', 'vencida', '2026-09-30');
        const resultado = await e.consultar();
        expect(resultado.totalEquipos).toBe(1);
        expect(resultado.equipos).toEqual([
          expect.objectContaining({
            equipo: 'd-min',
            estadoCalibracion: 'vigente',
            motivos: [],
          }),
        ]);
        expect((await e.consultar(true)).equipos).toEqual([]);
      }));
    it('OBS-17 · la fecha renovada prevalece sobre el estado vencido guardado', () =>
      enFlota(async (e) => {
        await e.lectura('D-1', '2026-10-01 08:00');
        await e.jornada('D-1', '2026-10-01');
        await e.inventario('D-1', 'vencida', '2026-12-31');
        const [d] = (await e.consultar()).equipos;
        expect(d).toMatchObject({ estadoCalibracion: 'vigente', motivos: [] });
        expect((await e.consultar(true)).equipos).toEqual([]);
      }));
    it('OBS-17 · conserva el estado guardado cuando el inventario no tiene fecha', () =>
      enFlota(async (e) => {
        await e.lectura('D-1', '2026-10-01 08:00');
        await e.jornada('D-1', '2026-10-01');
        await e.inventario('D-1', 'vencida', null);
        expect((await e.consultar(true)).equipos).toEqual([
          expect.objectContaining({
            estadoCalibracion: 'vencida',
            motivos: ['calibracion_vencida'],
          }),
        ]);
      }));
    it.each([
      ['2026-10-31', 'por_vencer'],
      ['2026-11-01', 'vigente'],
    ])('OBS-17 · para el vencimiento %s el estado es %s', (fecha, estadoCalibracion) =>
      enFlota(async (e) => {
        await e.limpio('D-1', 'vencida', fecha);
        expect((await e.consultar()).equipos[0]).toMatchObject({
          estadoCalibracion,
          motivos: [],
        });
        expect((await e.consultar(true)).equipos).toEqual([]);
      }));
  });

  describe('CP-HU23-08 · aislamiento y pruebas de gas', () => {
    it('no mezcla detectores, límites ni calibración de otro espacio', () =>
      enFlota(async (e) => {
        await e.limpio('D-MIO');
        await e.lectura('D-AJENO', '2026-10-01 08:00', 20, 'H2S', e.otroId);
        await e.lectura('D-MIO', '2026-10-01 09:00', 20, 'H2S', e.otroId);
        expect(
          (await e.consultar()).equipos.map((d) => [d.equipo, d.alarmas]),
        ).toEqual([['D-MIO', 0]]);
        expect(
          (
            await e.otro.flota({ desde: '2026-10-01', hasta: '2026-10-01' })
          ).equipos.map((d) => d.equipo),
        ).toEqual(['D-AJENO', 'D-MIO']);
      }));
    it('una prueba de gas ni crea fila ni genera alarma', () =>
      enFlota(async (e) => {
        await e.limpio('D-OK');
        await e.lectura(
          'D-OK',
          '2026-10-01 09:00',
          90,
          'H2S',
          e.programaId,
          true,
        );
        await e.lectura(
          'D-SOLO-BUMP',
          '2026-10-01 09:00',
          90,
          'H2S',
          e.programaId,
          true,
        );
        const r = await e.consultar();
        expect(r.equipos.map((d) => d.equipo)).toEqual(['D-OK']);
        expect(r.equipos[0].alarmas).toBe(0);
      }));
  });

  describe('CP-HU23-13 · volumen de la jornada real', () => {
    it(
      'resume 160 detectores de 144 lecturas en un día y en 31 días',
      () =>
        enFlota(async (e) => {
          const [{ id: imp }] = filasDe<{ id: string }>(
            await e.tx.execute(
              sql`SELECT id FROM gas_importaciones WHERE programa_id = ${e.programaId} LIMIT 1`,
            ),
          );
          await e.tx.execute(sql`
          INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, fecha_local, valor, unidad, es_prueba, hash)
          SELECT ${e.programaId}::uuid, ${imp}::uuid, 'H2S', 'FLOTA-' || n, ('2026-10-01'::date + d) + time '06:00' + m * interval '5 minutes',
                 CASE WHEN n % 10 = 0 AND m BETWEEN 10 AND 20 THEN 12 ELSE 1 END, 'ppm', false, md5(n || '-' || d || '-' || m)
          FROM generate_series(1, 160) n, generate_series(0, 30) d, generate_series(0, 143) m
        `);
          const medir = async (hasta: string) => {
            const t0 = performance.now();
            const r = await e.consultar(true, '2026-10-01', hasta);
            return {
              ms: Math.round(performance.now() - t0),
              total: r.totalEquipos,
              excepciones: r.equiposConExcepciones,
              bytes: JSON.stringify(r).length,
            };
          };
          const dia = await medir('2026-10-01');
          const mes = await medir('2026-10-31');
          expect(dia.total).toBe(160);
          expect(mes.total).toBe(160);
          const destino = process.env.QA_HU23_METRICAS;
          if (destino) {
            mkdirSync(dirname(destino), { recursive: true });
            writeFileSync(
              destino,
              JSON.stringify({ lecturas: 160 * 31 * 144, dia, mes }, null, 2),
            );
          }
        }),
      // Inserta 714 240 lecturas; en la regresión en serie tardó 249 s (OBS-73). No mide contra una meta.
      600_000,
    );
  });
});

describe('CP-HU23-09 · entradas inválidas en el controlador', () => {
  const flota = jest.fn(() => Promise.resolve({ equipos: [] }));
  const ctrl = Object.assign(
    Object.create(AnalisisDatosController.prototype) as object,
    {
      analisisDatosService: { flota },
    },
  ) as unknown as AnalisisDatosController;
  beforeEach(() => flota.mockClear());

  it.each(['si', 'TRUE', '2', ''])(
    'soloExcepciones=%j se rechaza y no consulta',
    (solo) => {
      expect(() => ctrl.flota('2026-10-01', '2026-10-01', solo)).toThrow(
        BadRequestException,
      );
      expect(flota).not.toHaveBeenCalled();
    },
  );
  it.each([
    ['true', true],
    ['1', true],
    ['false', false],
    ['0', false],
    [undefined, false],
  ])('soloExcepciones=%j se interpreta como %j', (solo, esperado) => {
    void ctrl.flota('2026-10-01', '2026-10-01', solo);
    expect(flota).toHaveBeenCalledWith({
      desde: '2026-10-01',
      hasta: '2026-10-01',
      soloExcepciones: esperado,
    });
  });
  const svc = Object.assign(
    Object.create(AnalisisDatosService.prototype) as AnalisisDatosService,
    {
      programaId: () =>
        Promise.reject(new Error('no debería llegar a resolver el espacio')),
    },
  );
  it.each([
    ['2026-13-01', '2026-13-02'],
    ['2026-02-30', '2026-03-01'],
    ['01/10/2026', '02/10/2026'],
    ['2026-10-02', '2026-10-01'],
    ['', ''],
    ["2026-10-01' OR 1=1", '2026-10-02'],
  ])('rango %j a %j responde 400 antes de consultar', async (desde, hasta) => {
    await expect(svc.flota({ desde, hasta })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
