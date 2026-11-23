/**
 * SIG-817 · QA de HT-92: justificaciones de alarma sin alarma.
 *
 *   SIG-795/796. Una justificación solo se crea o edita si apunta al comienzo
 *                real de una alarma vigente del mismo programa.
 *   SIG-797.     La auditoría encuentra las justificaciones que ya no tienen alarma.
 *   SIG-798.     Crear, modificar, borrar y consultar.
 *   CA-R1.       Criterio del refactor (Jira): los parsers cumplen una interfaz común.
 *
 * Corre contra las tablas reales de PostgreSQL, dentro de una transacción que
 * SIEMPRE se deshace. Pantalla: `backend/qa/sigma/playwright_ht92/`.
 *
 * Los títulos usan `CP-HT92-nn` y no `CP-nnn`: `qa-trazabilidad` lee el libro de
 * `minsur/`, donde esos números son otros casos. CP-HT92-01 = CP-087 del libro
 * de `sigma/`, y así en orden hasta CP-HT92-10 = CP-096.
 *
 * Sin DATABASE_URL local los casos con base quedan omitidos, no aprobados.
 */
import { randomUUID } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { config } from 'dotenv';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { sqlExisteAlarma } from './jornadas/analisis-datos-alarmas';
import { parserBlackline } from './importacion/parsers/analisis-datos-parser-blackline';
import { parserCrowcon } from './importacion/parsers/analisis-datos-parser-crowcon';
import type { ParserDetector } from './importacion/parsers/analisis-datos-parser';
import { AnalisisDatosService } from './analisis-datos.service';
import { GuardarJustificacionAlarmaGasDto } from './dto/guardar-justificacion-alarma-gas.dto';

config({ quiet: true });
const url = process.env.DATABASE_URL;
const local =
  !!url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
const describeSql = local ? describe : describe.skip;

const EQUIPO = 'QA-HT92-01';
const DIA = '2026-08-24';
type Lectura = [string, number, boolean?];
type Tx = Parameters<
  Parameters<ReturnType<typeof drizzle>['transaction']>[0]
>[0];

class Deshacer extends Error {
  constructor(readonly salida: unknown) {
    super('rollback de QA HT-92');
  }
}

/** Una caída de O₂ a `valor` en `hh:mm:ss` que vuelve a 20.6 a los 20 s. */
function caidaO2(hhmmss: string, valor = 19.4): Lectura[] {
  const t = Date.parse(`${DIA}T${hhmmss}Z`);
  const iso = (ms: number) =>
    new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
  return [
    [iso(t), valor],
    [iso(t + 10_000), valor],
    [iso(t + 20_000), 20.6],
  ];
}

const FONDO: Lectura[] = Array.from(
  { length: 13 },
  (_, i): Lectura => [
    `${DIA} ${String(9 + Math.floor((i * 15) / 60)).padStart(2, '0')}:${String((i * 15) % 60).padStart(2, '0')}:00`,
    20.9,
  ],
);

const CLAVE = {
  equipo: EQUIPO,
  gas: 'O2',
  nivel: 'baja',
  sentido: 'bajo',
  inicio: `${DIA}T10:07:14`,
} as const;

let cx: ReturnType<typeof postgres>;
let db: ReturnType<typeof drizzle>;

/** Crea un programa con O₂ y sus lecturas; devuelve el servicio de ese programa. */
async function sembrar(tx: Tx, lecturas: Lectura[]) {
  const codigo = `QA92-${randomUUID().slice(0, 8)}`;
  const [programa] = await tx.execute<{ id: string }>(sql`
    INSERT INTO programas (nombre, codigo) VALUES ('QA HT-92', ${codigo}) RETURNING id
  `);
  const [imp] = await tx.execute<{ id: string }>(sql`
    INSERT INTO gas_importaciones (programa_id, nombre_archivo)
    VALUES (${programa.id}, 'qa-ht92.xlsx') RETURNING id
  `);
  await tx.execute(sql`
    INSERT INTO gas_umbrales (programa_id, gas, unidad, limite_inferior, limite_superior)
    VALUES (${programa.id}, 'O2', '%vol', 19.5, 23.5)
  `);
  const filas = lecturas.map(
    ([t, v, prueba], n) =>
      sql`(${programa.id}, ${imp.id}, 'O2', ${EQUIPO}, ${t}::timestamp, ${v}, '%vol',
           ${prueba ?? false}, ${`qa92-${codigo}-${n}`})`,
  );
  await tx.execute(sql`
    INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, fecha_local,
                              valor, unidad, es_prueba, hash)
    VALUES ${sql.join(filas, sql`, `)}
  `);
  // El servicio real con `db` apuntando a la transacción. Se tipa aparte porque
  // `db` es privado y la intersección de Object.assign quedaría en `never`.
  const svc: AnalisisDatosService = Object.assign(
    Object.create(AnalisisDatosService.prototype) as object,
    { db: tx, programaId: () => Promise.resolve(programa.id) },
  ) as unknown as AnalisisDatosService;
  return { svc, programaId: programa.id };
}

async function enTransaccion<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    await db.transaction(async (tx) => {
      throw new Deshacer(await fn(tx));
    });
  } catch (e) {
    if (e instanceof Deshacer) return e.salida as T;
    throw e;
  }
  throw new Error('la transacción hizo COMMIT');
}

const notas = (tx: Tx, programaId: string) =>
  tx.execute<{ texto: string; inicio: string }>(sql`
    SELECT texto, to_char(inicio, 'YYYY-MM-DD"T"HH24:MI:SS') AS inicio
    FROM gas_alarma_justificaciones WHERE programa_id = ${programaId} ORDER BY inicio
  `);

const rango = (svc: AnalisisDatosService) =>
  svc.alarmasRango({
    equipo: EQUIPO,
    desde: `${DIA}T10:00`,
    hasta: `${DIA}T11:00`,
  });

describeSql('QA · HT-92 justificaciones de alarma (rollback)', () => {
  beforeAll(() => {
    cx = postgres(url!, { max: 1, connect_timeout: 5, onnotice: () => {} });
    db = drizzle(cx);
  });
  afterAll(async () => {
    await cx?.end();
  });
  jest.setTimeout(60_000);

  it('CP-HT92-01 · SIG-798 crear: la nota de una alarma real se guarda y se ve en rango y jornada', async () => {
    const r = await enTransaccion(async (tx) => {
      const { svc, programaId } = await sembrar(tx, [
        ...FONDO,
        ...caidaO2('10:07:14'),
      ]);
      const guardada = await svc.guardarJustificacionAlarma(
        { ...CLAVE, texto: '  Purga del espacio confinado  ' },
        null,
      );
      const [jornada] = await svc.seguridad({
        equipo: EQUIPO,
        desde: DIA,
        hasta: DIA,
      });
      return {
        guardada,
        rango: (await rango(svc)).alarmas.map((a) => a.justificacion),
        jornada: jornada.alarmas.map((a) => a.justificacion),
        filas: await notas(tx, programaId),
      };
    });
    expect(r.guardada).toMatchObject({
      ...CLAVE,
      texto: 'Purga del espacio confinado',
    });
    expect(r.rango).toEqual(['Purga del espacio confinado']);
    expect(r.jornada).toEqual(['Purga del espacio confinado']);
    expect(r.filas).toEqual([
      { texto: 'Purga del espacio confinado', inicio: CLAVE.inicio },
    ]);
  });

  it('CP-HT92-02 · SIG-798 modificar: reemplaza el texto sin duplicar la fila', async () => {
    const r = await enTransaccion(async (tx) => {
      const { svc, programaId } = await sembrar(tx, [
        ...FONDO,
        ...caidaO2('10:07:14'),
      ]);
      await svc.guardarJustificacionAlarma(
        { ...CLAVE, texto: 'Primera' },
        null,
      );
      await svc.guardarJustificacionAlarma(
        { ...CLAVE, gas: 'o2 ', texto: 'Corregida' },
        null,
      );
      return {
        filas: await notas(tx, programaId),
        rango: (await rango(svc)).alarmas,
      };
    });
    expect(r.filas).toEqual([{ texto: 'Corregida', inicio: CLAVE.inicio }]);
    expect(r.rango).toHaveLength(1);
    expect(r.rango[0].justificacion).toBe('Corregida');
  });

  it('CP-HT92-03 · SIG-798 borrar: un texto vacío o solo con espacios retira la nota', async () => {
    const r = await enTransaccion(async (tx) => {
      const { svc, programaId } = await sembrar(tx, [
        ...FONDO,
        ...caidaO2('10:07:14'),
      ]);
      await svc.guardarJustificacionAlarma(
        { ...CLAVE, texto: 'Temporal' },
        null,
      );
      const borrada = await svc.guardarJustificacionAlarma(
        { ...CLAVE, texto: '   ' },
        null,
      );
      return {
        borrada,
        filas: await notas(tx, programaId),
        rango: (await rango(svc)).alarmas,
      };
    });
    expect(r.borrada.texto).toBeNull();
    expect(r.filas).toEqual([]);
    expect(r.rango[0].justificacion).toBeNull();
  });

  it.each([
    ['un segundo después del comienzo', { inicio: `${DIA}T10:07:15` }],
    [
      'la segunda lectura del tramo, no su comienzo',
      { inicio: `${DIA}T10:07:24` },
    ],
    [
      'la lectura de vuelta, ya dentro del límite',
      { inicio: `${DIA}T10:07:34` },
    ],
    ['una hora sin ninguna alarma', { inicio: `${DIA}T09:30:00` }],
    ['otro nivel (evacuación)', { nivel: 'alta' as const }],
    ['otro sentido (acumulación)', { sentido: 'sobre' as const }],
    ['otro gas', { gas: 'H2S' }],
    ['otro equipo', { equipo: 'QA-HT92-OTRO' }],
  ])(
    'CP-HT92-04 · SIG-796 rechaza con 400 y sin guardar: %s',
    async (_, cambio) => {
      const r = await enTransaccion(async (tx) => {
        const { svc, programaId } = await sembrar(tx, [
          ...FONDO,
          ...caidaO2('10:07:14'),
        ]);
        const error = await svc
          .guardarJustificacionAlarma(
            { ...CLAVE, ...cambio, texto: 'Nota' },
            null,
          )
          .catch((e: unknown) => e);
        return { error, filas: await notas(tx, programaId) };
      });
      expect(r.error).toBeInstanceOf(BadRequestException);
      expect((r.error as BadRequestException).message).toBe(
        'La alarma indicada no existe. Recarga las alarmas de la jornada.',
      );
      expect(r.filas).toEqual([]);
    },
  );

  it('CP-HT92-04 · SIG-796 un cruce que solo existe en lecturas de prueba (bump) no es una alarma', async () => {
    const r = await enTransaccion(async (tx) => {
      const bump = caidaO2('10:07:14').map(([t, v]): Lectura => [t, v, true]);
      const { svc, programaId } = await sembrar(tx, [...FONDO, ...bump]);
      const error = await svc
        .guardarJustificacionAlarma({ ...CLAVE, texto: 'Nota' }, null)
        .catch((e: unknown) => e);
      return { error, filas: await notas(tx, programaId) };
    });
    expect(r.error).toBeInstanceOf(BadRequestException);
    expect(r.filas).toEqual([]);
  });

  it.each([
    ['2026-02-30T10:07:14'],
    ['2026-13-01T10:07:14'],
    ['0000-01-01T00:00:00'],
    ['2026-08-24T24:00:00'],
    ['2026-08-24T10:07'],
    ['2026-08-24 10:07:14'],
  ])(
    'CP-HT92-05 · SIG-796 una fecha imposible o mal escrita (%s) se rechaza con 400',
    async (inicio) => {
      const r = await enTransaccion(async (tx) => {
        const { svc, programaId } = await sembrar(tx, [
          ...FONDO,
          ...caidaO2('10:07:14'),
        ]);
        const error = await svc
          .guardarJustificacionAlarma({ ...CLAVE, inicio, texto: 'Nota' }, null)
          .catch((e: unknown) => e);
        return { error, filas: await notas(tx, programaId) };
      });
      expect(r.error).toBeInstanceOf(BadRequestException);
      expect(r.filas).toEqual([]);
    },
  );

  it('CP-HT92-06 · SIG-796 la alarma de otro programa no sirve para justificar en este', async () => {
    const r = await enTransaccion(async (tx) => {
      const a = await sembrar(tx, FONDO);
      const b = await sembrar(tx, [...FONDO, ...caidaO2('10:07:14')]);
      await b.svc.guardarJustificacionAlarma(
        { ...CLAVE, texto: 'Nota de B' },
        null,
      );
      const error = await a.svc
        .guardarJustificacionAlarma(
          { ...CLAVE, texto: 'Intento desde A' },
          null,
        )
        .catch((e: unknown) => e);
      return {
        error,
        enA: await notas(tx, a.programaId),
        enB: await notas(tx, b.programaId),
      };
    });
    expect(r.error).toBeInstanceOf(BadRequestException);
    expect(r.enA).toEqual([]);
    expect(r.enB).toEqual([{ texto: 'Nota de B', inicio: CLAVE.inicio }]);
  });

  it('CP-HT92-07 · SIG-796 nota histórica: si la alarma deja de existir no se edita, pero sí se retira', async () => {
    const r = await enTransaccion(async (tx) => {
      const { svc, programaId } = await sembrar(tx, [
        ...FONDO,
        ...caidaO2('10:07:14'),
      ]);
      await svc.guardarJustificacionAlarma(
        { ...CLAVE, texto: 'Original' },
        null,
      );
      // Las lecturas del tramo se reemplazan por otras dentro del límite.
      await tx.execute(sql`
        UPDATE gas_lecturas SET valor = 20.4
        WHERE programa_id = ${programaId} AND valor < 19.5
      `);
      const edicion = await svc
        .guardarJustificacionAlarma({ ...CLAVE, texto: 'Editada' }, null)
        .catch((e: unknown) => e);
      const tras = await notas(tx, programaId);
      const retiro = await svc.guardarJustificacionAlarma(
        { ...CLAVE, texto: '' },
        null,
      );
      return { edicion, tras, retiro, fin: await notas(tx, programaId) };
    });
    expect(r.edicion).toBeInstanceOf(BadRequestException);
    expect(r.tras).toEqual([{ texto: 'Original', inicio: CLAVE.inicio }]);
    expect(r.retiro.texto).toBeNull();
    expect(r.fin).toEqual([]);
  });

  it('CP-HT92-08 · SIG-797 la consulta de la auditoría lista solo las justificaciones sin alarma', async () => {
    // La misma consulta que `backend/scripts/auditar-justificaciones-alarma.ts`,
    // dentro de la transacción para poder sembrar una nota huérfana a propósito
    // (la API ya no deja crearla).
    const r = await enTransaccion(async (tx) => {
      const { svc, programaId } = await sembrar(tx, [
        ...FONDO,
        ...caidaO2('10:07:14'),
      ]);
      await svc.guardarJustificacionAlarma({ ...CLAVE, texto: 'Válida' }, null);
      await tx.execute(sql`
        INSERT INTO gas_alarma_justificaciones (programa_id, equipo, gas, nivel, sentido, inicio, texto)
        VALUES (${programaId}, ${EQUIPO}, 'O2', 'baja', 'bajo', ${`${DIA}T10:07:24`}::timestamp, 'Huérfana')
      `);
      const existe = sqlExisteAlarma({
        programaId: sql`j.programa_id`,
        equipo: sql`j.equipo`,
        gas: sql`j.gas`,
        nivel: sql`j.nivel`,
        sentido: sql`j.sentido`,
        inicio: sql`date_trunc('second', j.inicio)`,
      });
      const [control] = await tx.execute<{ revisadas: number }>(sql`
        SELECT count(*)::int AS revisadas FROM gas_alarma_justificaciones WHERE programa_id = ${programaId}
      `);
      const huerfanas = await tx.execute<{ texto: string }>(sql`
        SELECT j.texto FROM gas_alarma_justificaciones j
        WHERE j.programa_id = ${programaId} AND NOT ${existe}
      `);
      return { revisadas: control.revisadas, huerfanas: Array.from(huerfanas) };
    });
    expect(r.revisadas).toBe(2);
    expect(r.huerfanas).toEqual([{ texto: 'Huérfana' }]);
  });
});

describe('QA · HT-92 validación de la entrada (DTO, sin base)', () => {
  const valida = { ...CLAVE, texto: 'Nota' };
  const errores = async (cuerpo: Record<string, unknown>) =>
    (
      await validate(plainToInstance(GuardarJustificacionAlarmaGasDto, cuerpo))
    ).map((e) => e.property);

  it.each([
    ['nivel fuera de alta/baja', { nivel: 'media' }, 'nivel'],
    ['sentido fuera de sobre/bajo', { sentido: 'arriba' }, 'sentido'],
    ['inicio sin segundos', { inicio: '2026-08-24T10:07' }, 'inicio'],
    ['texto de más de 2000 caracteres', { texto: 'x'.repeat(2001) }, 'texto'],
    ['equipo vacío', { equipo: '' }, 'equipo'],
    ['gas de más de 20 caracteres', { gas: 'G'.repeat(21) }, 'gas'],
  ])('CP-HT92-09 · el API rechaza %s', async (_, cambio, campo) => {
    expect(await errores({ ...valida, ...cambio })).toEqual([campo]);
  });

  it('CP-HT92-09 · un cuerpo válido no tiene errores', async () => {
    expect(await errores(valida)).toEqual([]);
    expect(await errores({ ...valida, texto: '' })).toEqual([]);
  });
});

describe('QA · HT-92 CA-R1 interfaz común de parsers (sin base)', () => {
  const parsers: ParserDetector[] = [parserBlackline, parserCrowcon];

  it('CP-HT92-10 · Blackline y Crowcon cumplen la misma interfaz ParserDetector', () => {
    for (const p of parsers) {
      expect(typeof p.acepta).toBe('function');
      expect(typeof p.parsear).toBe('function');
      expect(typeof p.comprobarCadencia).toBe('function');
      expect(p.mensajeSinDatos.length).toBeGreaterThan(0);
    }
    expect(parsers.map((p) => p.origen)).toEqual(['blackline', 'crowcon']);
  });

  it('CP-HT92-10 · cada parser declara qué archivos acepta sin mirar el fabricante desde fuera', () => {
    expect(parserCrowcon.acepta('turno.csv')).toBe(true);
    expect(parserCrowcon.acepta('STEL.xlsx')).toBe(false);
    expect(parserBlackline.acepta('STEL.xlsx')).toBe(true);
  });
});
