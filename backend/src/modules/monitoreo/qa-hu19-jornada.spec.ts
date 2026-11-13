/**
 * SIG-824 · HU-19 «Registrar la jornada (SSOst0026)»: validación de los
 * criterios de aceptación, los flujos y los errores (subtareas de desarrollo
 * SIG-775 a SIG-778).
 *
 *   1. Un equipo con lecturas en un día tiene una jornada (tarjeta) por día,
 *      con lo que le falta declarar.
 *   2. Inicio, fin, acompañante, evacuación, comunicado a y observaciones se
 *      guardan asociados al equipo y la fecha.
 *   3. Una hora de inicio posterior a la de fin no se guarda.
 *   4. Con alarma alta y evacuación marcada, sin hora de evacuación o de
 *      comunicación, se pide completarlas.
 *   5. «Copiar estas horas» completa inicio y fin con las del detector.
 *
 * Aparte, CP-HU19-06 junta los errores de entrada que no son de ningún
 * criterio: formatos, una fecha que no existe (SIG:DEF-06), un día sin
 * lecturas (SIG:OBS-04) y unas horas de evacuación fuera de orden
 * (SIG:OBS-05). Los tres se corrigieron el 22/10 y sus pruebas, que antes
 * fijaban el fallo, ahora afirman el comportamiento correcto.
 *
 * Los criterios 1 y 5 tienen además su parte de pantalla (la lista de
 * pendientes y el botón viven en `SeguridadJornadas.tsx`); se ejecutan en el
 * navegador y quedan en la evidencia. Aquí se prueba lo que la pantalla recibe
 * del API y lo que el API acepta.
 *
 * El servicio es el de producción y el SQL corre contra PostgreSQL, dentro de
 * una transacción que SIEMPRE se deshace (programas de usar y tirar).
 *
 * Ninguna prueba usa `it.failing`: al 22/10 no queda ningún defecto abierto
 * de esta historia.
 *
 * Desde el ADR 0115 (23/10) un borrador admite evacuación y comunicación
 * incompletas: las reglas del criterio 4 y de SIG:OBS-05 se exigen al cerrar la
 * jornada, así que esos casos envían `estado: 'cerrada'` (HT-92, 11/11). La
 * fecha inexistente y el día sin lecturas se rechazan en cualquier guardado.
 *
 * Los títulos usan `CP-HU19-nn` y no `CP-nnn`: `qa-trazabilidad` lee el libro
 * de `minsur/`, donde CP-008 a CP-013 ya son otros casos.
 *
 * Sin DATABASE_URL las pruebas quedan omitidas, no aprobadas.
 */
import { randomUUID } from 'node:crypto';
import { ValidationPipe } from '@nestjs/common';
import * as dotenv from 'dotenv';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql } from 'drizzle-orm';
import {
  AnalisisDatosService,
  type GuardarRegistroSeguridadInput,
} from './analisis-datos.service';
import { GuardarRegistroSeguridadGasDto } from './dto/guardar-registro-seguridad-gas.dto';

dotenv.config({ quiet: true });

const hayBase = !!process.env.DATABASE_URL;
const describeBase = hayBase ? describe : describe.skip;
if (!hayBase) {
  console.warn('SIG-824: HU-19 omitida sin DATABASE_URL, no aprobada.');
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

// ── Las jornadas sembradas ──────────────────────────────────────────────────

type Lectura = [string, number];

const EQUIPO = 'QA-HU19-01';
const OTRO_EQUIPO = 'QA-HU19-02';
/** Día con alarma alta de H₂S (≥ 15 ppm, evacuación del SSOst0026). */
const DIA_ALTA = '2026-08-24';
/** Día tranquilo, con lecturas que no caen en minuto redondo. */
const DIA_CALMA = '2026-08-25';
/** Día sin lecturas entre los dos días con lecturas. */
const DIA_SIN = '2026-08-26';
const DIA_ULTIMO = '2026-08-27';

/** `n` lecturas desde `inicio`, cada `pasoSeg`, todas con el mismo valor. */
function serieCada(
  inicio: string,
  n: number,
  pasoSeg: number,
  valor: number,
): Lectura[] {
  const t0 = new Date(`${inicio}Z`).getTime();
  return Array.from(
    { length: n },
    (_, i): Lectura => [
      new Date(t0 + i * pasoSeg * 1000)
        .toISOString()
        .slice(0, 19)
        .replace('T', ' '),
      valor,
    ],
  );
}

const LECTURAS: Array<[string, Lectura[]]> = [
  [
    EQUIPO,
    [
      // 24/08: 06:00 a 07:00, con un tramo de 18 ppm a las 06:30.
      ...serieCada(`${DIA_ALTA}T06:00:00`, 6, 300, 2),
      [`${DIA_ALTA} 06:30:10`, 18],
      [`${DIA_ALTA} 06:30:20`, 18],
      [`${DIA_ALTA} 06:30:30`, 3],
      ...serieCada(`${DIA_ALTA}T06:35:00`, 6, 300, 2),
      // 25/08: el detector se enciende a las 05:35:12 y se apaga a las 18:23:47.
      ...serieCada(`${DIA_CALMA}T05:35:12`, 154, 300, 1),
      [`${DIA_CALMA} 18:23:47`, 1],
      // 27/08: el 26 no hubo monitoreo.
      ...serieCada(`${DIA_ULTIMO}T07:00:00`, 12, 300, 1),
    ],
  ],
  // Otro detector del mismo programa, solo el 24/08.
  [OTRO_EQUIPO, serieCada(`${DIA_ALTA}T08:00:00`, 12, 300, 1)],
];

// ── Harness: dos programas dentro de una transacción que se deshace ─────────

class Deshacer<T> extends Error {
  constructor(readonly salida: T) {
    super('rollback de la prueba de QA');
  }
}
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const servicioDe = (tx: Tx, programaId: string): AnalisisDatosService =>
  Object.assign(
    Object.create(AnalisisDatosService.prototype) as AnalisisDatosService,
    {
      db: tx,
      programaId: () => Promise.resolve(programaId),
    },
  );

interface Entorno {
  svc: AnalisisDatosService;
  /** El mismo equipo y los mismos días, en otro programa. */
  otro: AnalisisDatosService;
  tx: Tx;
  programaId: string;
  /** Filas de `gas_registro_seguridad` del programa. */
  filas: () => Promise<Array<{ equipo: string; fecha: string }>>;
}

async function sembrar(tx: Tx, programaId: string) {
  const [imp] = (await tx.execute(sql`
    INSERT INTO gas_importaciones (programa_id, nombre_archivo)
    VALUES (${programaId}, 'qa-hu19.xlsx') RETURNING id
  `)) as unknown as { id: string }[];
  await tx.execute(sql`
    INSERT INTO gas_umbrales (programa_id, gas, unidad, limite_inferior, limite_superior,
                              evacuacion, stel, twa, fuente_norma)
    VALUES (${programaId}, 'H2S', 'ppm', NULL, 10, 15, 15, 10, 'SSOst0026 6.1.5.A')
  `);
  let n = 0;
  const filas = LECTURAS.flatMap(([equipo, lecturas]) =>
    lecturas.map(
      ([t, v]) =>
        sql`(${programaId}, ${imp.id}, 'H2S', ${equipo}, ${t}::timestamp, ${v}, 'ppm', false,
             ${`qa19${String(n++).padStart(6, '0')}`})`,
    ),
  );
  await tx.execute(sql`
    INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, fecha_local,
                              valor, unidad, es_prueba, hash)
    VALUES ${sql.join(filas, sql`, `)}
  `);
}

async function enJornadas<T>(fn: (e: Entorno) => Promise<T>): Promise<T> {
  try {
    await db.transaction(async (tx) => {
      const crear = async () => {
        const [p] = (await tx.execute(sql`
          INSERT INTO programas (nombre, codigo)
          VALUES ('QA HU-19', ${`QA-H19-${randomUUID().slice(0, 8)}`}) RETURNING id
        `)) as unknown as { id: string }[];
        await sembrar(tx, p.id);
        return p.id;
      };
      const programaId = await crear();
      const otroId = await crear();
      const filas = async () =>
        (await tx.execute(sql`
          SELECT equipo, to_char(fecha, 'YYYY-MM-DD') AS fecha
          FROM gas_registro_seguridad WHERE programa_id = ${programaId}
          ORDER BY equipo, fecha
        `)) as unknown as Array<{ equipo: string; fecha: string }>;
      throw new Deshacer(
        await fn({
          svc: servicioDe(tx, programaId),
          otro: servicioDe(tx, otroId),
          tx,
          programaId,
          filas,
        }),
      );
    });
  } catch (e) {
    if (e instanceof Deshacer) return e.salida as T;
    throw e;
  }
  throw new Error('la transacción hizo COMMIT: no debería llegar aquí');
}

/** Registro completo y válido de un día; se pisan los campos que pida el caso. */
const registro = (
  fecha: string,
  cambios: Partial<GuardarRegistroSeguridadInput> = {},
): GuardarRegistroSeguridadInput => ({
  equipo: EQUIPO,
  fecha,
  horaInicio: '06:00',
  horaFin: '07:05',
  monitorista: 'Trabajador de prueba',
  acompanante: null,
  evacuacion: false,
  evacuacionHora: null,
  comunicadoA: null,
  comunicacionHora: null,
  observaciones: null,
  ...cambios,
});

const jornadas = (svc: AnalisisDatosService, equipo = EQUIPO) =>
  svc.seguridad({ equipo, desde: DIA_ALTA, hasta: DIA_ULTIMO });

const jornadaDe = async (
  svc: AnalisisDatosService,
  fecha: string,
  equipo = EQUIPO,
) => (await jornadas(svc, equipo)).find((j) => j.fecha === fecha);

/** El mensaje con que se rechaza, o null si se guardó. */
const rechazo = (p: Promise<unknown>) =>
  p.then(
    () => null,
    (e: Error & { status?: number; getStatus?: () => number }) => ({
      mensaje: e.message,
      status: e.getStatus?.() ?? 500,
    }),
  );

const validar = (cuerpo: unknown) =>
  new ValidationPipe({ transform: true }).transform(cuerpo, {
    type: 'body',
    metatype: GuardarRegistroSeguridadGasDto,
  });
const rechazaDto = (cuerpo: unknown) =>
  (validar(cuerpo) as Promise<unknown>).then(
    () => false,
    () => true,
  );

// El describe raíz no nombra ningún caso: cada hijo nombra uno solo.
describeBase('QA · HU-19 registrar la jornada (SSOst0026)', () => {
  jest.setTimeout(60_000);

  describe('CP-HU19-01 · criterio 1: una jornada por día con lecturas, con lo que le falta', () => {
    it('cada día con lecturas sale una sola vez, del más reciente al más antiguo; el día sin lecturas no sale', async () => {
      const dias = await enJornadas(async ({ svc }) =>
        (await jornadas(svc)).map((j) => j.fecha),
      );
      expect(dias).toEqual([DIA_ULTIMO, DIA_CALMA, DIA_ALTA]);
      expect(dias).not.toContain(DIA_SIN);
    });

    it('cada jornada trae lo que la tarjeta necesita: horas del detector, lecturas, gases y alarmas del día', async () => {
      const [alta, calma] = await enJornadas(async ({ svc }) => [
        await jornadaDe(svc, DIA_ALTA),
        await jornadaDe(svc, DIA_CALMA),
      ]);
      expect(alta).toMatchObject({
        primeraLectura: '06:00',
        ultimaLectura: '07:00',
        lecturas: 15,
        gases: ['H2S'],
      });
      expect(
        alta!.alarmas.some((a) => a.gas === 'H2S' && a.nivel === 'alta'),
      ).toBe(true);
      expect(calma).toMatchObject({
        primeraLectura: '05:35',
        ultimaLectura: '18:23',
        lecturas: 155,
      });
      expect(calma!.alarmas).toEqual([]);
    });

    it('sin nada declarado la jornada llega sin registro: la pantalla la marca pendiente (hora, trabajador y evacuación)', async () => {
      const alta = await enJornadas(async ({ svc }) =>
        jornadaDe(svc, DIA_ALTA),
      );
      expect(alta!.registro).toBeNull();
    });

    it('cada equipo ve solo sus días', async () => {
      const dias = await enJornadas(async ({ svc }) =>
        (await jornadas(svc, OTRO_EQUIPO)).map((j) => j.fecha),
      );
      expect(dias).toEqual([DIA_ALTA]);
    });
  });

  describe('CP-HU19-02 · criterio 2: lo declarado queda asociado al equipo y la fecha', () => {
    const completo = registro(DIA_ALTA, {
      horaInicio: '05:50',
      horaFin: '07:10',
      monitorista: 'Juan Pérez',
      acompanante: 'Ana Quispe',
      evacuacion: true,
      evacuacionHora: '06:31',
      comunicadoA: 'Supervisor de guardia',
      comunicacionHora: '06:33',
      observaciones: 'Fuga en la válvula 3; se ventiló el área.',
    });

    it('los seis datos vuelven tal cual con la jornada de ese equipo y ese día', async () => {
      const { devuelto, jornada } = await enJornadas(async ({ svc }) => ({
        devuelto: await svc.guardarRegistroSeguridad(completo, null),
        jornada: await jornadaDe(svc, DIA_ALTA),
      }));
      const esperado = {
        horaInicio: '05:50',
        horaFin: '07:10',
        monitorista: 'Juan Pérez',
        acompanante: 'Ana Quispe',
        evacuacion: true,
        evacuacionHora: '06:31',
        comunicadoA: 'Supervisor de guardia',
        comunicacionHora: '06:33',
        observaciones: 'Fuga en la válvula 3; se ventiló el área.',
      };
      expect(devuelto).toMatchObject(esperado);
      expect(jornada!.registro).toMatchObject(esperado);
    });

    it('no se pega a otro día, a otro equipo ni a otro programa', async () => {
      const r = await enJornadas(async ({ svc, otro }) => {
        await svc.guardarRegistroSeguridad(completo, null);
        return {
          otroDia: (await jornadaDe(svc, DIA_CALMA))!.registro,
          otroEquipo: (await jornadaDe(svc, DIA_ALTA, OTRO_EQUIPO))!.registro,
          otroPrograma: (await jornadaDe(otro, DIA_ALTA))!.registro,
        };
      });
      expect(r).toEqual({
        otroDia: null,
        otroEquipo: null,
        otroPrograma: null,
      });
    });

    it('volver a guardar el mismo día lo reemplaza: una sola fila, con lo último', async () => {
      const { filas, jornada } = await enJornadas(async ({ svc, filas }) => {
        await svc.guardarRegistroSeguridad(completo, null);
        await svc.guardarRegistroSeguridad(
          { ...completo, observaciones: 'Corregido', acompanante: null },
          null,
        );
        return {
          filas: await filas(),
          jornada: await jornadaDe(svc, DIA_ALTA),
        };
      });
      expect(filas).toEqual([{ equipo: EQUIPO, fecha: DIA_ALTA }]);
      expect(jornada!.registro).toMatchObject({
        observaciones: 'Corregido',
        acompanante: null,
      });
    });

    it('el acompañante y las observaciones son opcionales; los textos se guardan sin espacios sobrantes', async () => {
      const devuelto = await enJornadas(async ({ svc }) =>
        svc.guardarRegistroSeguridad(
          registro(DIA_CALMA, {
            monitorista: '  Juan Pérez  ',
            acompanante: '   ',
          }),
          null,
        ),
      );
      expect(devuelto).toMatchObject({
        monitorista: 'Juan Pérez',
        acompanante: null,
        observaciones: null,
      });
    });
  });

  describe('CP-HU19-03 · criterio 3: el inicio posterior al fin no se guarda', () => {
    it.each([
      ['07:15', '06:00'],
      ['06:01', '06:00'],
      ['23:59', '00:00'],
    ])(
      'inicio %s y fin %s se rechaza con 400 y un mensaje, sin guardar nada',
      async (horaInicio, horaFin) => {
        const { r, filas } = await enJornadas(async ({ svc, filas }) => ({
          r: await rechazo(
            svc.guardarRegistroSeguridad(
              registro(DIA_CALMA, { horaInicio, horaFin }),
              null,
            ),
          ),
          filas: await filas(),
        }));
        expect(r).toEqual({
          status: 400,
          mensaje: 'La hora de inicio no puede ser posterior a la hora de fin.',
        });
        expect(filas).toEqual([]);
      },
    );

    it('un registro ya guardado no se pisa con uno que pone el inicio después del fin', async () => {
      const jornada = await enJornadas(async ({ svc }) => {
        await svc.guardarRegistroSeguridad(
          registro(DIA_CALMA, { horaInicio: '05:35', horaFin: '18:23' }),
          null,
        );
        await rechazo(
          svc.guardarRegistroSeguridad(
            registro(DIA_CALMA, { horaInicio: '19:00', horaFin: '18:23' }),
            null,
          ),
        );
        return jornadaDe(svc, DIA_CALMA);
      });
      expect(jornada!.registro).toMatchObject({
        horaInicio: '05:35',
        horaFin: '18:23',
      });
    });

    it('inicio antes del fin, en el mismo minuto, o con una de las dos vacía, se guarda', async () => {
      const r = await enJornadas(async ({ svc }) => [
        await rechazo(
          svc.guardarRegistroSeguridad(
            registro(DIA_CALMA, { horaInicio: '05:35', horaFin: '18:23' }),
            null,
          ),
        ),
        await rechazo(
          svc.guardarRegistroSeguridad(
            registro(DIA_CALMA, { horaInicio: '06:30', horaFin: '06:30' }),
            null,
          ),
        ),
        await rechazo(
          svc.guardarRegistroSeguridad(
            registro(DIA_CALMA, { horaInicio: '06:30', horaFin: null }),
            null,
          ),
        ),
      ]);
      expect(r).toEqual([null, null, null]);
    });
  });

  describe('CP-HU19-04 · criterio 4: con alarma alta y evacuación marcada se piden sus horas', () => {
    const evacuado = (
      evacuacionHora: string | null,
      comunicacionHora: string | null,
    ) =>
      registro(DIA_ALTA, {
        evacuacion: true,
        evacuacionHora,
        comunicadoA: 'Supervisor de guardia',
        comunicacionHora,
      });
    // ADR 0115: la regla se exige al cerrar; un borrador puede ir incompleto.
    const alCerrar = (r: GuardarRegistroSeguridadInput) => ({
      ...r,
      estado: 'cerrada' as const,
    });

    it('la precondición se cumple: el 24/08 cruzó el nivel de evacuación del H₂S', async () => {
      const j = await enJornadas(async ({ svc }) => jornadaDe(svc, DIA_ALTA));
      expect(
        j!.alarmas.filter((a) => a.nivel === 'alta').map((a) => a.gas),
      ).toEqual(['H2S']);
    });

    it.each([
      ['sin hora de evacuación', null, '06:33'],
      ['sin hora de comunicación', '06:31', null],
      ['sin ninguna de las dos', null, null],
    ])(
      '%s se rechaza con 400 pidiendo las dos horas, y no queda nada',
      async (_c, ev, com) => {
        const { r, filas } = await enJornadas(async ({ svc, filas }) => ({
          r: await rechazo(
            svc.guardarRegistroSeguridad(alCerrar(evacuado(ev, com)), null),
          ),
          filas: await filas(),
        }));
        expect(r).toEqual({
          status: 400,
          mensaje: 'Indica la hora de evacuación y la hora de la comunicación.',
        });
        expect(filas).toEqual([]);
      },
    );

    it('sin a quién se comunicó también se rechaza', async () => {
      const r = await enJornadas(async ({ svc }) =>
        rechazo(
          svc.guardarRegistroSeguridad(
            alCerrar({ ...evacuado('06:31', '06:33'), comunicadoA: '  ' }),
            null,
          ),
        ),
      );
      expect(r).toMatchObject({
        status: 400,
        mensaje: 'Indica a quién se comunicó la evacuación.',
      });
    });

    it('con las dos horas y el destinatario se guarda', async () => {
      const j = await enJornadas(async ({ svc }) => {
        await svc.guardarRegistroSeguridad(evacuado('06:31', '06:33'), null);
        return jornadaDe(svc, DIA_ALTA);
      });
      expect(j!.registro).toMatchObject({
        evacuacion: true,
        evacuacionHora: '06:31',
        comunicacionHora: '06:33',
      });
    });

    it('sin evacuación marcada se guarda aunque hubo alarma alta: queda pendiente en la pantalla, no bloqueado', async () => {
      const j = await enJornadas(async ({ svc }) => {
        await svc.guardarRegistroSeguridad(registro(DIA_ALTA), null);
        return jornadaDe(svc, DIA_ALTA);
      });
      expect(j!.registro).toMatchObject({ evacuacion: false });
      expect(j!.alarmas.some((a) => a.nivel === 'alta')).toBe(true);
    });
  });

  describe('CP-HU19-05 · criterio 5: «Copiar estas horas» completa inicio y fin', () => {
    it('las horas del detector llegan en HH:MM, el formato que el formulario y el API aceptan', async () => {
      const calma = await enJornadas(async ({ svc }) =>
        jornadaDe(svc, DIA_CALMA),
      );
      // 05:35:12 y 18:23:47: los segundos se descartan, no se redondean.
      expect([calma!.primeraLectura, calma!.ultimaLectura]).toEqual([
        '05:35',
        '18:23',
      ]);
      expect(
        await rechazaDto({
          equipo: EQUIPO,
          fecha: DIA_CALMA,
          monitorista: 'Juan',
          horaInicio: calma!.primeraLectura,
          horaFin: calma!.ultimaLectura,
        }),
      ).toBe(false);
    });

    it('guardar las horas copiadas las deja como inicio y fin de la jornada', async () => {
      const j = await enJornadas(async ({ svc }) => {
        const antes = (await jornadaDe(svc, DIA_CALMA))!;
        await svc.guardarRegistroSeguridad(
          registro(DIA_CALMA, {
            horaInicio: antes.primeraLectura,
            horaFin: antes.ultimaLectura,
          }),
          null,
        );
        return jornadaDe(svc, DIA_CALMA);
      });
      expect(j!.registro).toMatchObject({
        horaInicio: '05:35',
        horaFin: '18:23',
      });
    });

    it('declarar otras horas no cambia las del detector ni las lecturas', async () => {
      const [antes, despues] = await enJornadas(async ({ svc }) => {
        const antes = await jornadaDe(svc, DIA_CALMA);
        await svc.guardarRegistroSeguridad(
          registro(DIA_CALMA, { horaInicio: '05:00', horaFin: '19:00' }),
          null,
        );
        return [antes, await jornadaDe(svc, DIA_CALMA)];
      });
      expect(despues).toMatchObject({
        primeraLectura: antes!.primeraLectura,
        ultimaLectura: antes!.ultimaLectura,
        lecturas: antes!.lecturas,
      });
      expect(despues!.registro).toMatchObject({
        horaInicio: '05:00',
        horaFin: '19:00',
      });
    });
  });

  describe('CP-HU19-06 · errores: lo que el API no debe aceptar', () => {
    it('el API rechaza horas y fechas con otro formato (400 del DTO)', async () => {
      const base = { equipo: EQUIPO, fecha: DIA_ALTA, monitorista: 'Juan' };
      expect(await rechazaDto(base)).toBe(false);
      expect(await rechazaDto({ ...base, horaInicio: '7:15' })).toBe(true);
      expect(await rechazaDto({ ...base, horaFin: '24:00' })).toBe(true);
      expect(await rechazaDto({ ...base, evacuacionHora: '06:30:15' })).toBe(
        true,
      );
      expect(await rechazaDto({ ...base, fecha: '24/08/2026' })).toBe(true);
      expect(
        await rechazaDto({ ...base, observaciones: 'x'.repeat(2001) }),
      ).toBe(true);
    });

    // SIG:DEF-06 (corregido el 22/10). Antes la fecha llegaba a PostgreSQL y
    // volvía como 500.
    it.each(['2026-02-30', '2026-13-01', '2026-04-31'])(
      'una fecha que no existe (%s) se rechaza con un 400 que lo dice',
      async (fecha) => {
        const r = await enJornadas(async ({ svc }) =>
          rechazo(svc.guardarRegistroSeguridad(registro(fecha), null)),
        );
        expect(r).toEqual({
          status: 400,
          mensaje: 'La fecha de la jornada no existe.',
        });
      },
    );

    // SIG:OBS-04 (corregida el 22/10). Antes se guardaba donde ninguna
    // tarjeta lo mostraba.
    it('un día sin lecturas del equipo no se puede declarar, y no queda nada', async () => {
      const { r, otroEquipo, filas } = await enJornadas(
        async ({ svc, filas }) => ({
          r: await rechazo(
            svc.guardarRegistroSeguridad(registro(DIA_SIN), null),
          ),
          // El 25/08 tiene lecturas del primer equipo, no del segundo.
          otroEquipo: await rechazo(
            svc.guardarRegistroSeguridad(
              { ...registro(DIA_CALMA), equipo: OTRO_EQUIPO },
              null,
            ),
          ),
          filas: await filas(),
        }),
      );
      const mensaje =
        'El equipo no tiene lecturas ese día: no hay jornada que declarar.';
      expect(r).toEqual({ status: 400, mensaje });
      expect(otroEquipo).toEqual({ status: 400, mensaje });
      expect(filas).toEqual([]);
    });

    // ADR 0115: el orden de la evacuación se exige al cerrar la jornada.
    const evacuado = (evacuacionHora: string, comunicacionHora: string) =>
      registro(DIA_ALTA, {
        evacuacion: true,
        evacuacionHora,
        comunicadoA: 'Supervisor de guardia',
        comunicacionHora,
        estado: 'cerrada',
      });

    // SIG:OBS-05 (corregida el 22/10). La jornada del 24/08 se declara de
    // 06:00 a 07:05 y la alarma alta empieza a las 06:30.
    it.each([
      [
        'evacuación antes del inicio (05:00)',
        '05:00',
        '06:40',
        'La hora de evacuación y la de la comunicación deben estar dentro de la jornada.',
      ],
      [
        'comunicación después del fin (07:30)',
        '06:31',
        '07:30',
        'La hora de evacuación y la de la comunicación deben estar dentro de la jornada.',
      ],
      [
        'evacuación antes de la alarma alta (06:20)',
        '06:20',
        '06:40',
        'La evacuación no puede ser anterior a la alarma alta de las 06:30.',
      ],
      [
        'comunicación antes de la evacuación',
        '06:40',
        '06:35',
        'La comunicación no puede ser anterior a la evacuación.',
      ],
    ])(
      '%s se rechaza con 400, y no queda nada',
      async (_c, ev, com, mensaje) => {
        const { r, filas } = await enJornadas(async ({ svc, filas }) => ({
          r: await rechazo(
            svc.guardarRegistroSeguridad(evacuado(ev, com), null),
          ),
          filas: await filas(),
        }));
        expect(r).toEqual({ status: 400, mensaje });
        expect(filas).toEqual([]);
      },
    );

    /** Cerrar exige todas las alarmas del día justificadas (ADR 0115). */
    const justificarDia = async (svc: AnalisisDatosService, fecha: string) => {
      for (const a of (await jornadaDe(svc, fecha))?.alarmas ?? [])
        await svc.guardarJustificacionAlarma(
          {
            equipo: EQUIPO,
            gas: a.gas,
            nivel: a.nivel,
            sentido: a.sentido,
            inicio: a.inicio,
            texto: 'Justificación de prueba',
          },
          null,
        );
    };

    it('en el borde se acepta: evacuación en el minuto de la alarma y comunicación en el mismo minuto', async () => {
      const r = await enJornadas(async ({ svc }) => {
        await justificarDia(svc, DIA_ALTA);
        return rechazo(
          svc.guardarRegistroSeguridad(evacuado('06:30', '06:30'), null),
        );
      });
      expect(r).toBeNull();
    });

    it('sin alarma alta en el día, la evacuación declarada solo tiene que caer dentro de la jornada y en orden', async () => {
      const r = await enJornadas(async ({ svc }) => {
        await justificarDia(svc, DIA_CALMA);
        const cerrar = (comunicacionHora: string) =>
          rechazo(
            svc.guardarRegistroSeguridad(
              registro(DIA_CALMA, {
                horaInicio: '07:35',
                horaFin: '18:23',
                evacuacion: true,
                evacuacionHora: '14:10',
                comunicadoA: 'Supervisor de guardia',
                comunicacionHora,
                estado: 'cerrada',
              }),
              null,
            ),
          );
        // Primero el rechazo: una jornada cerrada ya no admite otro guardado.
        // El caso real de la base local de Minsur: comunicación 06:30,
        // evacuación 14:10, con la jornada declarada desde las 07:35.
        const fueraDeOrden = await cerrar('06:30');
        return [await cerrar('14:15'), fueraDeOrden];
      });
      expect(r[0]).toBeNull();
      expect(r[1]).toMatchObject({ status: 400 });
    });
  });
});
