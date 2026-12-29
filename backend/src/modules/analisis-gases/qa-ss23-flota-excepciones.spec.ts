/**
 * SS-23 · HU-22 «Ver vista de flota con solo excepciones» — QA rondas 1 y 2.
 *
 * Ronda 2 (develop 8098f9d0): CP-586 exige ya lo correcto tras SS-419 (DEF-75) y
 * se agregan CP-631 a CP-634 sobre los detectores sin lecturas.
 *
 * Subtareas: SS-84 (HU-22-T01, condiciones de excepción) y SS-85 (HU-22-T02,
 * consulta y filtro). Commit del ticket: 0144a9be, probado sobre develop
 * 5b031c03.
 *
 *   CA-01. Las condiciones que son excepciones están definidas.
 *   CA-02. La consulta filtra los detectores con excepciones.
 *   CA-03. La flota filtrada muestra el motivo de cada excepción  (pantalla:
 *          `backend/qa/sigma/playwright_ss23/`).
 *   CA-04. Hay pruebas con flotas con y sin excepciones y varias condiciones.
 *
 * `hu22-excepciones.spec.ts` (del desarrollo) prueba la clasificación con
 * dobles. Aquí el servicio y el controlador son los de producción y corren
 * contra las tablas reales dentro de una transacción que SIEMPRE se deshace.
 *
 * Sin DATABASE_URL las pruebas de base quedan OMITIDAS, no aprobadas.
 */
import { randomUUID } from 'node:crypto';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as dotenv from 'dotenv';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { PermisosGuard } from '../../common/guards/permisos.guard';
import { AnalisisDatosController } from './analisis-datos.controller';
import { AnalisisDatosService } from './analisis-datos.service';
import { motivosFlota, type DetectorFlota } from './flota-gases';

dotenv.config({ quiet: true });

const hayBase = !!process.env.DATABASE_URL;
const describeBase = hayBase ? describe : describe.skip;
if (!hayBase) {
  console.warn('SS-23: las pruebas de base quedan OMITIDAS, no aprobadas.');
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

const servicioDe = (tx: Tx, programaId: string): AnalisisDatosService =>
  Object.assign(Object.create(AnalisisDatosService.prototype) as object, {
    db: tx,
    programaId: () => Promise.resolve(programaId),
  }) as unknown as AnalisisDatosService;

async function crearPrograma(tx: Tx) {
  const [p] = filasDe<{ id: string }>(
    await tx.execute(sql`
      INSERT INTO programas (nombre, codigo)
      VALUES ('QA SS-23', ${`QA-S23-${randomUUID().slice(0, 8)}`}) RETURNING id
    `),
  );
  const [imp] = filasDe<{ id: string }>(
    await tx.execute(sql`
      INSERT INTO gas_importaciones (programa_id, nombre_archivo)
      VALUES (${p.id}, 'qa-ss23.xlsx') RETURNING id
    `),
  );
  const [tipo] = filasDe<{ id: string }>(
    await tx.execute(sql`
      INSERT INTO tipos_equipo (nombre, programa_id)
      VALUES ('Detector QA SS-23', ${p.id}) RETURNING id
    `),
  );
  await tx.execute(sql`
    INSERT INTO gas_umbrales (programa_id, gas, unidad, limite_inferior, limite_superior, evacuacion, stel, twa, fuente_norma)
    VALUES (${p.id}, 'H2S', 'ppm', NULL, 10, 15, 15, 10, 'SSOst0026 6.1.5.A'),
           (${p.id}, 'O2', '%', 19.5, 23.5, NULL, NULL, NULL, 'SSOst0026 6.1.5.A')
  `);
  return { id: p.id, importacion: imp.id, tipo: tipo.id };
}

interface Entorno {
  svc: AnalisisDatosService;
  otro: AnalisisDatosService;
  lectura: (
    equipo: string,
    t: string,
    valor?: number,
    gas?: string,
    enOtro?: boolean,
    prueba?: boolean,
  ) => Promise<void>;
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
    extra?: { tipo?: string; activo?: boolean; enOtro?: boolean },
  ) => Promise<void>;
  catalogo: (serie: string, vence: string | null) => Promise<void>;
  limpio: (equipo: string) => Promise<void>;
  consultar: (
    solo?: boolean,
    desde?: string,
    hasta?: string,
  ) => ReturnType<AnalisisDatosService['flota']>;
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
        enOtro = false,
        prueba = false,
      ) => {
        const p = enOtro ? b : a;
        await tx.execute(sql`
          INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, fecha_local, valor, unidad, es_prueba, hash)
          VALUES (${p.id}, ${p.importacion}, ${gas}, ${equipo}, ${t}::timestamp, ${valor},
                  ${gas === 'O2' ? '%' : 'ppm'}, ${prueba}, ${`qaSS23${String(n++).padStart(8, '0')}`})
        `);
      };
      const tramo: Entorno['tramo'] = async (
        equipo,
        inicio,
        valores,
        gas = 'H2S',
      ) => {
        const t0 = Date.parse(`${inicio.replace(' ', 'T')}:00Z`);
        for (const [i, v] of valores.entries())
          await lectura(
            equipo,
            new Date(t0 + i * 300_000)
              .toISOString()
              .slice(0, 19)
              .replace('T', ' '),
            v,
            gas,
          );
      };
      const jornada: Entorno['jornada'] = async (equipo, fecha) => {
        await tx.execute(sql`
          INSERT INTO gas_registro_seguridad (programa_id, equipo, fecha)
          VALUES (${a.id}, ${equipo}, ${fecha}::date)
        `);
      };
      const inventario: Entorno['inventario'] = async (
        equipo,
        estado,
        fecha,
        { tipo, activo = true, enOtro = false } = {},
      ) => {
        const p = enOtro ? b : a;
        let tipoId = p.tipo;
        if (tipo)
          [{ id: tipoId }] = filasDe<{ id: string }>(
            await tx.execute(sql`
              INSERT INTO tipos_equipo (nombre, programa_id)
              VALUES (${tipo}, ${p.id}) RETURNING id
            `),
          );
        await tx.execute(sql`
          INSERT INTO equipos (tipo_equipo_id, numero_serie, estado_calibracion, fecha_proxima_calibracion, programa_id, activo)
          VALUES (${tipoId}, ${equipo}, ${estado}::estado_calibracion, ${fecha}::date, ${p.id}, ${activo})
        `);
      };
      const catalogo: Entorno['catalogo'] = async (serie, vence) => {
        await tx.execute(sql`
          INSERT INTO gas_detectores (programa_id, serie, marca, modelo, fecha_vencimiento, tenant_id)
          SELECT id, ${serie}, 'Blackline', 'G7c', ${vence}::date, tenant_id
          FROM programas WHERE id = ${a.id}
        `);
      };
      const limpio: Entorno['limpio'] = async (equipo) => {
        await lectura(equipo, '2026-10-01 08:00');
        await jornada(equipo, '2026-10-01');
        await inventario(equipo, 'vigente', '2026-12-31');
      };
      const svc = servicioDe(tx, a.id);
      throw new Deshacer(
        await fn({
          svc,
          otro: servicioDe(tx, b.id),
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
const series = (equipos: DetectorFlota[]) => equipos.map((d) => d.equipo);

// ── CA-01 · reglas de clasificación, sin base ────────────────────────────────

const conforme: Omit<DetectorFlota, 'motivos'> = {
  equipo: 'CONFORME',
  gas: 'H2S',
  gases: ['H2S'],
  alarmas: 0,
  horasFueraLimite: 0,
  jornadasSinRegistrar: 0,
  estadoCalibracion: 'vigente',
  fechaProximaCalibracion: '2027-12-31',
};

describe('CP-567 · CA-01: cada condición produce su motivo y solo ese', () => {
  it.each([
    ['una alarma', { alarmas: 1 }, ['alarmas']],
    [
      'un segundo fuera de límite',
      { horasFueraLimite: 1 / 3600 },
      ['fuera_limite'],
    ],
    ['un día sin registro', { jornadasSinRegistrar: 1 }, ['sin_registro']],
    [
      'calibración vencida',
      { estadoCalibracion: 'vencida' },
      ['calibracion_vencida'],
    ],
    [
      'sin certificado',
      { estadoCalibracion: 'sin_certificado' },
      ['sin_certificado'],
    ],
  ])('%s da %p', (_titulo, cambios, esperados) => {
    expect(
      motivosFlota({ ...conforme, ...cambios } as typeof conforme),
    ).toEqual(esperados);
  });

  it('conserva los cuatro motivos simultáneos, sin duplicados y en orden estable', () => {
    expect(
      motivosFlota({
        ...conforme,
        alarmas: 3,
        horasFueraLimite: 0.5,
        jornadasSinRegistrar: 2,
        estadoCalibracion: 'vencida',
      }),
    ).toEqual([
      'alarmas',
      'fuera_limite',
      'sin_registro',
      'calibracion_vencida',
    ]);
  });
});

describe('CP-568 · CA-01: lo que NO es excepción', () => {
  it.each([
    ['vigente', 'vigente'],
    ['por vencer', 'por_vencer'],
  ])(
    'un detector conforme con calibración %s no tiene motivos',
    (_t, estado) => {
      expect(
        motivosFlota({
          ...conforme,
          estadoCalibracion: estado,
        } as typeof conforme),
      ).toEqual([]);
    },
  );

  it('los contadores en cero no generan motivos', () => {
    expect(motivosFlota(conforme)).toEqual([]);
  });
});

// ── CA-02 · validación de entradas del controlador, sin base ─────────────────

describe('CP-574 · CA-02: valores aceptados y rechazados de soloExcepciones', () => {
  const ctrl = (flota: jest.Mock) =>
    new AnalisisDatosController(
      { flota } as unknown as AnalisisDatosService,
      {} as never,
      {} as never,
    );

  it.each([
    ['true', true],
    ['1', true],
    ['false', false],
    ['0', false],
  ])('«%s» se interpreta como %p', (valor, esperado) => {
    const flota = jest.fn().mockResolvedValue({});
    ctrl(flota).flota('2026-10-01', '2026-10-02', valor);
    expect(flota).toHaveBeenCalledWith({
      desde: '2026-10-01',
      hasta: '2026-10-02',
      soloExcepciones: esperado,
    });
  });

  it('omitirlo conserva el contrato previo: consulta completa', () => {
    const flota = jest.fn().mockResolvedValue({});
    ctrl(flota).flota('2026-10-01', '2026-10-02', undefined);
    expect(flota).toHaveBeenCalledWith({
      desde: '2026-10-01',
      hasta: '2026-10-02',
      soloExcepciones: false,
    });
  });

  it.each([['TRUE'], ['si'], ['sí'], ['2'], [''], ['null'], ['on']])(
    '«%s» se rechaza con 400 y no llega al servicio',
    (valor) => {
      const flota = jest.fn();
      expect(() =>
        ctrl(flota).flota('2026-10-01', '2026-10-02', valor),
      ).toThrow(BadRequestException);
      expect(flota).not.toHaveBeenCalled();
    },
  );
});

// ── CA-02/CA-03 · permisos del endpoint ──────────────────────────────────────

describe('CP-583 · CA-02: permiso exigido por /flota frente al resto del módulo', () => {
  const guard = new PermisosGuard(new Reflector());
  const contexto = (
    metodo: 'flota' | 'serie' | 'resumen',
    permisos: string[],
  ) =>
    ({
      getHandler: () => AnalisisDatosController.prototype[metodo],
      getClass: () => AnalisisDatosController,
      switchToHttp: () => ({
        getRequest: () => ({ user: { rolNombre: 'lider_proyecto', permisos } }),
      }),
    }) as never;

  it('un usuario con campo:fichas_revisar entra a la flota', async () => {
    await expect(
      guard.canActivate(contexto('flota', ['campo:fichas_revisar'])),
    ).resolves.toBe(true);
  });

  it('un usuario sin permisos del módulo recibe 403 en la flota', async () => {
    await expect(
      guard.canActivate(contexto('flota', ['equipos:ver'])),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('la lectura delegada campo:gases_consultar abre serie y resumen', async () => {
    await expect(
      guard.canActivate(contexto('serie', ['campo:gases_consultar'])),
    ).resolves.toBe(true);
    await expect(
      guard.canActivate(contexto('resumen', ['campo:gases_consultar'])),
    ).resolves.toBe(true);
  });

  it('la misma lectura delegada NO abre la flota: el handler no la acepta', async () => {
    await expect(
      guard.canActivate(contexto('flota', ['campo:gases_consultar'])),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

// ── Contra el esquema real ───────────────────────────────────────────────────

describeBase('QA · SS-23 vista de flota filtrada sobre el esquema real', () => {
  describe('CP-569 · CA-01: la calibración se mide contra el último día del rango', () => {
    it('vence después del rango consultado: no es excepción', () =>
      enFlota(async (e) => {
        await e.lectura('CAL-FUTURA', '2026-10-01 08:00');
        await e.jornada('CAL-FUTURA', '2026-10-01');
        await e.inventario('CAL-FUTURA', 'vigente', '2026-10-15');
        const r = await e.consultar(false, '2026-10-01', '2026-10-01');
        expect(fila(r.equipos, 'CAL-FUTURA').estadoCalibracion).toBe(
          'por_vencer',
        );
        expect(fila(r.equipos, 'CAL-FUTURA').motivos).toEqual([]);
      }));

    it('el mismo detector es excepción si el rango termina después del vencimiento', () =>
      enFlota(async (e) => {
        await e.lectura('CAL-FUTURA', '2026-10-20 08:00');
        await e.jornada('CAL-FUTURA', '2026-10-20');
        await e.inventario('CAL-FUTURA', 'vigente', '2026-10-15');
        const r = await e.consultar(true, '2026-10-20', '2026-10-20');
        expect(fila(r.equipos, 'CAL-FUTURA').estadoCalibracion).toBe('vencida');
        expect(fila(r.equipos, 'CAL-FUTURA').motivos).toEqual([
          'calibracion_vencida',
        ]);
      }));

    it('sin fila de inventario ni catálogo queda como sin certificado', () =>
      enFlota(async (e) => {
        await e.lectura('SIN-CERT', '2026-10-01 08:00');
        await e.jornada('SIN-CERT', '2026-10-01');
        const r = await e.consultar(true);
        expect(fila(r.equipos, 'SIN-CERT').motivos).toEqual([
          'sin_certificado',
        ]);
      }));
  });

  describe('CP-570 · CA-01: alarmas sin duración medible y bump tests', () => {
    it('una sola lectura sobre el límite es excepción aunque no acumule horas', () =>
      enFlota(async (e) => {
        await e.lectura('PICO', '2026-10-01 08:00', 12);
        await e.jornada('PICO', '2026-10-01');
        await e.inventario('PICO', 'vigente', '2026-12-31');
        const d = fila((await e.consultar(true)).equipos, 'PICO');
        expect(d.alarmas).toBeGreaterThan(0);
        expect(d.motivos).toContain('alarmas');
      }));

    it('las lecturas marcadas como prueba (bump test) no crean excepciones', () =>
      enFlota(async (e) => {
        await e.lectura('BUMP', '2026-10-01 08:00', 50, 'H2S', false, true);
        const r = await e.consultar(false);
        expect(series(r.equipos)).not.toContain('BUMP');
        expect(r.totalEquipos).toBe(0);
      }));
  });

  describe('CP-571 · CA-01: los tramos simultáneos cuentan una sola vez', () => {
    it('H2S y O2 fuera de límite a la vez no duplican las horas', () =>
      enFlota(async (e) => {
        const valoresH2S = [12, 12, 12, 12, 12, 1];
        const valoresO2 = [18, 18, 18, 18, 18, 21];
        await e.tramo('SIMULTANEO', '2026-10-01 08:00', valoresH2S, 'H2S');
        await e.tramo('SIMULTANEO', '2026-10-01 08:00', valoresO2, 'O2');
        await e.jornada('SIMULTANEO', '2026-10-01');
        await e.inventario('SIMULTANEO', 'vigente', '2026-12-31');

        await e.tramo('SOLO-H2S', '2026-10-01 08:00', valoresH2S, 'H2S');
        await e.jornada('SOLO-H2S', '2026-10-01');
        await e.inventario('SOLO-H2S', 'vigente', '2026-12-31');

        const r = await e.consultar(true);
        const doble = fila(r.equipos, 'SIMULTANEO');
        const simple = fila(r.equipos, 'SOLO-H2S');
        expect(doble.horasFueraLimite).toBeCloseTo(simple.horasFueraLimite, 6);
        expect(doble.motivos).toContain('fuera_limite');
      }));
  });

  describe('CP-572 · CA-02: el filtro recorta la lista sin tocar los contadores', () => {
    it('solo salen los detectores con motivos; total y conteo describen la flota entera', () =>
      enFlota(async (e) => {
        await e.limpio('OK-1');
        await e.limpio('OK-2');
        await e.lectura('CON-ALARMA', '2026-10-01 08:00', 12);
        await e.jornada('CON-ALARMA', '2026-10-01');
        await e.inventario('CON-ALARMA', 'vigente', '2026-12-31');

        const r = await e.consultar(true);
        expect(series(r.equipos)).toEqual(['CON-ALARMA']);
        expect(r.totalEquipos).toBe(3);
        expect(r.equiposConExcepciones).toBe(1);
        expect(r.desde).toBe('2026-10-01');
        expect(r.hasta).toBe('2026-10-01');
      }));

    it('cada detector devuelto trae al menos un motivo', () =>
      enFlota(async (e) => {
        await e.limpio('OK-1');
        await e.lectura('SIN-REGISTRO', '2026-10-01 08:00');
        await e.inventario('SIN-REGISTRO', 'vigente', '2026-12-31');
        await e.lectura('VENCIDO', '2026-10-01 08:00');
        await e.jornada('VENCIDO', '2026-10-01');
        await e.inventario('VENCIDO', 'vigente', '2026-09-01');

        const r = await e.consultar(true);
        expect(r.equipos).toHaveLength(2);
        for (const d of r.equipos) expect(d.motivos.length).toBeGreaterThan(0);
      }));
  });

  describe('CP-573 · CA-02: la consulta completa sigue intacta', () => {
    it('sin filtro salen todos y los contadores coinciden con los filtrados', () =>
      enFlota(async (e) => {
        await e.limpio('OK-1');
        await e.lectura('CON-ALARMA', '2026-10-01 08:00', 12);
        await e.jornada('CON-ALARMA', '2026-10-01');
        await e.inventario('CON-ALARMA', 'vigente', '2026-12-31');

        const completa = await e.consultar(false);
        const filtrada = await e.consultar(true);
        expect(series(completa.equipos).sort()).toEqual(['CON-ALARMA', 'OK-1']);
        expect(completa.totalEquipos).toBe(filtrada.totalEquipos);
        expect(completa.equiposConExcepciones).toBe(
          filtrada.equiposConExcepciones,
        );
        expect(fila(completa.equipos, 'OK-1').motivos).toEqual([]);
      }));
  });

  describe('CP-575 · CA-02: rangos inválidos', () => {
    it.each([
      ['fecha con formato libre', '01/10/2026', '2026-10-02'],
      ['mes inexistente', '2026-13-01', '2026-10-02'],
      ['día inexistente', '2026-02-30', '2026-10-02'],
      ['vacío', '', '2026-10-02'],
    ])('%s se rechaza con 400', (_t, desde, hasta) =>
      enFlota(async (e) => {
        await expect(e.consultar(true, desde, hasta)).rejects.toBeInstanceOf(
          BadRequestException,
        );
      }),
    );

    it('el fin anterior al inicio se rechaza con 400', () =>
      enFlota(async (e) => {
        await expect(
          e.consultar(true, '2026-10-05', '2026-10-01'),
        ).rejects.toBeInstanceOf(BadRequestException);
      }));

    it('31 días se aceptan y 32 se rechazan', () =>
      enFlota(async (e) => {
        await expect(
          e.consultar(true, '2026-10-01', '2026-10-31'),
        ).resolves.toMatchObject({ desde: '2026-10-01', hasta: '2026-10-31' });
        await expect(
          e.consultar(true, '2026-10-01', '2026-11-01'),
        ).rejects.toBeInstanceOf(BadRequestException);
      }));
  });

  describe('CP-576 · CA-02: flota sin mediciones en el periodo', () => {
    it('devuelve cero totales y lista vacía, con y sin filtro', () =>
      enFlota(async (e) => {
        await e.lectura('FUERA-DEL-RANGO', '2026-09-01 08:00');
        for (const solo of [true, false]) {
          const r = await e.consultar(solo, '2026-10-01', '2026-10-01');
          expect(r).toMatchObject({
            totalEquipos: 0,
            equiposConExcepciones: 0,
            equipos: [],
          });
        }
      }));
  });

  describe('CP-577 · CA-02: flota conforme', () => {
    it('la lista filtrada queda vacía pero el total conserva la flota real', () =>
      enFlota(async (e) => {
        await e.limpio('OK-1');
        await e.limpio('OK-2');
        const r = await e.consultar(true);
        expect(r.equipos).toEqual([]);
        expect(r.totalEquipos).toBe(2);
        expect(r.equiposConExcepciones).toBe(0);
      }));
  });

  describe('CP-582 · CA-02: aislamiento entre programas', () => {
    it('la flota de un programa no incluye detectores ni excepciones de otro', () =>
      enFlota(async (e) => {
        await e.lectura('MIO', '2026-10-01 08:00', 12);
        await e.jornada('MIO', '2026-10-01');
        await e.inventario('MIO', 'vigente', '2026-12-31');
        await e.lectura('AJENO', '2026-10-01 08:00', 50, 'H2S', true);

        const mia = await e.consultar(true);
        expect(series(mia.equipos)).toEqual(['MIO']);
        expect(mia.totalEquipos).toBe(1);

        const ajena = await e.otro.flota({
          desde: '2026-10-01',
          hasta: '2026-10-01',
          soloExcepciones: false,
        });
        expect(series(ajena.equipos)).toEqual(['AJENO']);
        expect(series(ajena.equipos)).not.toContain('MIO');
      }));
  });

  describe('CP-586 · CA-02: detector sin lecturas con la calibración vencida (DEF-75)', () => {
    it.each([
      [
        'inventario',
        (e: Entorno) => e.inventario('PARADO', 'vencida', '2026-09-01'),
      ],
      [
        'catálogo del módulo',
        (e: Entorno) => e.catalogo('PARADO', '2026-09-01'),
      ],
    ])(
      'registrado en %s aparece en ambas vistas con su motivo',
      (_n, registrar) =>
        enFlota(async (e) => {
          await registrar(e);
          await e.limpio('OK-1');
          const filtrada = await e.consultar(true);
          const completa = await e.consultar(false);
          expect(series(filtrada.equipos)).toEqual(['PARADO']);
          expect(series(completa.equipos)).toEqual(['OK-1', 'PARADO']);
          expect(completa).toMatchObject({
            totalEquipos: 2,
            equiposConExcepciones: 1,
          });
          expect(fila(filtrada.equipos, 'PARADO')).toMatchObject({
            motivos: ['calibracion_vencida'],
            fechaProximaCalibracion: '2026-09-01',
            gases: [],
            alarmas: 0,
            horasFueraLimite: 0,
            jornadasSinRegistrar: 0,
          });
        }),
    );
  });

  describe('CP-631 · CA-01: sin lecturas solo cuenta la calibración vencida o ausente', () => {
    it('sin certificado aparece; vigente y por vencer no', () =>
      enFlota(async (e) => {
        await e.catalogo('SIN-CERT', null);
        await e.catalogo('VIGENTE', '2027-06-30');
        await e.catalogo('POR-VENCER', '2026-10-20');
        const r = await e.consultar(false);
        expect(series(r.equipos)).toEqual(['SIN-CERT']);
        expect(r.equipos[0].motivos).toEqual(['sin_certificado']);
      }));
    it('vencer el último día del rango todavía no es excepción; el siguiente sí', () =>
      enFlota(async (e) => {
        await e.catalogo('LIMITE', '2026-10-01');
        expect((await e.consultar(true)).equipos).toEqual([]);
        const r = await e.consultar(true, '2026-10-01', '2026-10-02');
        expect(series(r.equipos)).toEqual(['LIMITE']);
      }));
  });

  describe('CP-632 · CA-02: una sola fila por detector', () => {
    it('la misma serie en catálogo e inventario no se repite y manda el catálogo', () =>
      enFlota(async (e) => {
        await e.catalogo('DOBLE', '2026-09-01');
        await e.inventario(' doble ', 'vigente', '2027-06-30');
        const r = await e.consultar(true);
        expect(series(r.equipos)).toEqual(['DOBLE']);
        expect(r.equipos[0].motivos).toEqual(['calibracion_vencida']);
      }));
    it('un detector con lecturas y serie escrita distinta tampoco se repite', () =>
      enFlota(async (e) => {
        await e.lectura('ACTIVO-1', '2026-10-01 08:00');
        await e.catalogo(' activo-1 ', '2026-09-01');
        const r = await e.consultar(false);
        expect(series(r.equipos)).toEqual(['ACTIVO-1']);
        expect(r.totalEquipos).toBe(1);
      }));
  });

  describe('CP-633 · CA-02: la flota solo contiene detectores de gases', () => {
    it.each(['Sonómetro', 'Dosímetro de ruido', 'Calibrador acústico'])(
      'un equipo de tipo «%s» con la calibración vencida no es un detector',
      (tipo) =>
        enFlota(async (e) => {
          await e.limpio('OK-1');
          await e.inventario('NO-GASES', 'vencida', '2026-09-01', { tipo });
          const r = await e.consultar(false);
          expect(series(r.equipos)).toEqual(['OK-1']);
          expect(r).toMatchObject({
            totalEquipos: 1,
            equiposConExcepciones: 0,
          });
        }),
    );
  });

  describe('CP-634 · CA-02: los equipos dados de baja no requieren atención', () => {
    it('un detector con activo = false y calibración vencida no aparece', () =>
      enFlota(async (e) => {
        await e.limpio('OK-1');
        await e.inventario('DE-BAJA', 'vencida', '2026-09-01', {
          activo: false,
        });
        const r = await e.consultar(false);
        expect(series(r.equipos)).toEqual(['OK-1']);
      }));
  });

  describe('CP-582 · CA-02: aislamiento de los detectores sin lecturas (ronda 2)', () => {
    it('el parado de otro programa no aparece en este, y sí en el suyo', () =>
      enFlota(async (e) => {
        await e.limpio('OK-1');
        await e.inventario('PARADO-AJENO', 'vencida', '2026-09-01', {
          enOtro: true,
        });
        expect(series((await e.consultar(false)).equipos)).toEqual(['OK-1']);
        const ajena = await e.otro.flota({
          desde: '2026-10-01',
          hasta: '2026-10-01',
          soloExcepciones: true,
        });
        expect(series(ajena.equipos)).toEqual(['PARADO-AJENO']);
      }));
  });
});
