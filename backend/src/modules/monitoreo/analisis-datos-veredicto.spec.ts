import { randomUUID } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import * as dotenv from 'dotenv';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { AnalisisDatosService } from './analisis-datos.service';
import {
  armarJornadas,
  estadoJornada,
  type FilaGasJornada,
} from './analisis-datos-veredicto';

dotenv.config({ quiet: true });

/** Un gas de un día con una hora entera medida cada 5 min. */
function gas(
  equipo: string,
  fecha: string,
  nombre: string,
  extra: Partial<FilaGasJornada> = {},
): FilaGasJornada {
  return {
    equipo,
    fecha,
    gas: nombre,
    lecturas: 100,
    primera: '06:00',
    ultima: '14:00',
    usuario: null,
    periodo_min: 480,
    cobertura_min: 480,
    cadencia_min: 5,
    ...extra,
  };
}

describe('HU-08 estado de conformidad por jornada (SIG-374)', () => {
  it.each([
    [[], [], 'conforme'],
    [[{ nivel: 'baja' as const }], [], 'con_alarmas'],
    [
      [{ nivel: 'baja' as const }, { nivel: 'alta' as const }],
      [],
      'no_conforme',
    ],
    [[], ['SO2'], 'incompleta'],
    // La alarma es un hecho aunque la medición sea corta.
    [[{ nivel: 'baja' as const }], ['SO2'], 'con_alarmas'],
  ])(
    'alarmas %j y gases incompletos %j → %s',
    (alarmas, incompletos, estado) => {
      expect(estadoJornada(alarmas, incompletos)).toBe(estado);
    },
  );

  it('agrupa por equipo y día y ordena de la más reciente a la más antigua', () => {
    const jornadas = armarJornadas(
      [
        gas('B', '2026-10-01', 'H2S'),
        gas('A', '2026-10-02', 'O2', { primera: '07:10', ultima: '15:00' }),
        gas('A', '2026-10-02', 'H2S', { primera: '06:55', ultima: '14:30' }),
        gas('A', '2026-10-01', 'H2S'),
      ],
      [],
      [],
    );
    expect(jornadas.map((j) => [j.fecha, j.equipo])).toEqual([
      ['2026-10-02', 'A'],
      ['2026-10-01', 'A'],
      ['2026-10-01', 'B'],
    ]);
    expect(jornadas[0]).toMatchObject({
      gases: ['H2S', 'O2'],
      lecturas: 200,
      primeraLectura: '06:55',
      ultimaLectura: '15:00',
      estado: 'conforme',
    });
  });

  it('las alarmas solo cuentan en su jornada', () => {
    const [a, b] = armarJornadas(
      [gas('A', '2026-10-01', 'H2S'), gas('B', '2026-10-01', 'H2S')],
      [
        { equipo: 'A', fecha: '2026-10-01', nivel: 'alta' },
        { equipo: 'A', fecha: '2026-10-01', nivel: 'baja' },
      ],
      [],
    );
    expect(a).toMatchObject({
      equipo: 'A',
      estado: 'no_conforme',
      alarmas: 2,
      alarmasEvacuacion: 1,
    });
    expect(b).toMatchObject({ equipo: 'B', estado: 'conforme', alarmas: 0 });
  });

  it('una hora sin medición suficiente deja la jornada incompleta y nombra el gas', () => {
    const [j] = armarJornadas(
      [
        gas('A', '2026-10-01', 'H2S'),
        gas('A', '2026-10-01', 'SO2', { periodo_min: 40, cobertura_min: 40 }),
      ],
      [],
      [],
    );
    expect(j).toMatchObject({
      estado: 'incompleta',
      gasesIncompletos: ['SO2'],
    });
  });

  it('el trabajador es el monitorista del registro; sin él, el usuario del export', () => {
    const jornadas = armarJornadas(
      [
        gas('A', '2026-10-01', 'H2S', { usuario: 'Usuario export' }),
        gas('B', '2026-10-01', 'H2S', { usuario: 'Ana Q.' }),
        gas('B', '2026-10-01', 'O2', { usuario: 'Ana Q.' }),
        gas('C', '2026-10-01', 'H2S'),
      ],
      [],
      [
        { equipo: 'A', fecha: '2026-10-01', monitorista: ' Juan Pérez ' },
        { equipo: 'C', fecha: '2026-10-01', monitorista: '   ' },
      ],
    );
    expect(jornadas.map((j) => j.trabajador)).toEqual([
      'Juan Pérez',
      'Ana Q.',
      null,
    ]);
  });
});

const describeBase = process.env.DATABASE_URL ? describe : describe.skip;
describeBase('HU-08 jornadas con PostgreSQL y consulta real (SIG-374)', () => {
  let admin: ReturnType<typeof postgres>;
  let cx: ReturnType<typeof postgres>;
  let servicio: AnalisisDatosService;
  const esquema = 'qa_hu08_' + randomUUID().replace(/-/g, '');
  const programa = randomUUID();
  const otro = randomUUID();

  beforeAll(async () => {
    admin = postgres(process.env.DATABASE_URL!, { max: 1 });
    await admin`CREATE SCHEMA ${admin(esquema)}`;
    cx = postgres(process.env.DATABASE_URL!, {
      max: 1,
      connection: { search_path: esquema },
    });
    await cx.unsafe(`
      CREATE TABLE gas_lecturas (programa_id uuid, equipo text, gas text, unidad text, fecha_local timestamp, valor numeric, eventos text[], usuario text, es_prueba boolean DEFAULT false);
      CREATE TABLE gas_umbrales (programa_id uuid, gas text, limite_inferior numeric, limite_superior numeric, evacuacion numeric);
      CREATE TABLE gas_registro_seguridad (programa_id uuid, equipo text, fecha date, monitorista text);
      CREATE INDEX ON gas_lecturas (programa_id, equipo, gas, fecha_local);
    `);
    servicio = Object.assign(
      Object.create(AnalisisDatosService.prototype) as AnalisisDatosService,
      {
        db: drizzle(cx),
        programaId: () => Promise.resolve(programa),
      },
    );
  });
  afterAll(async () => {
    if (cx) await cx.end();
    if (admin) {
      await admin`DROP SCHEMA IF EXISTS ${admin(esquema)} CASCADE`;
      await admin.end();
    }
  });
  beforeEach(async () => {
    await cx.unsafe(
      'TRUNCATE gas_lecturas, gas_umbrales, gas_registro_seguridad',
    );
    await cx`INSERT INTO gas_umbrales VALUES (${programa}, 'H2S', NULL, 10, 15), (${programa}, 'O2', 19.5, 23.5, NULL)`;
  });

  /** Lecturas cada 5 min de `desde` durante `minutos`, con `pico` en `picoEn` si se pide. */
  async function jornada(
    equipo: string,
    dia: string,
    opciones: {
      gas?: string;
      base?: number;
      minutos?: number;
      pico?: number;
      picoEn?: string;
      p?: string;
      prueba?: boolean;
      usuario?: string;
    } = {},
  ) {
    const {
      gas: g = 'H2S',
      base = 1,
      minutos = 120,
      p = programa,
      prueba = false,
      usuario = null,
    } = opciones;
    for (let m = 0; m <= minutos; m += 5) {
      const t = new Date(Date.parse(`${dia}T08:00:00Z`) + m * 60_000)
        .toISOString()
        .slice(0, 19)
        .replace('T', ' ');
      const valor =
        opciones.picoEn && t.slice(11, 16) === opciones.picoEn
          ? opciones.pico!
          : base;
      await cx`INSERT INTO gas_lecturas (programa_id, equipo, gas, unidad, fecha_local, valor, usuario, es_prueba)
        VALUES (${p}, ${equipo}, ${g}, ${g === 'O2' ? '%vol' : 'ppm'}, ${t}::text::timestamp, ${valor}, ${usuario}, ${prueba})`;
    }
  }

  it('devuelve los cuatro estados en el último mes con lecturas', async () => {
    await jornada('CONF', '2026-10-01');
    await jornada('BAJA', '2026-10-02', { picoEn: '09:00', pico: 11 });
    await jornada('ALTA', '2026-10-03', { picoEn: '09:00', pico: 16 });
    await jornada('CORTA', '2026-10-04', { minutos: 30 });
    const r = await servicio.jornadas({});
    expect(r.desde).toBe('2026-09-04');
    expect(r.hasta).toBe('2026-10-04');
    expect(r.jornadas.map((j) => [j.equipo, j.estado])).toEqual([
      ['CORTA', 'incompleta'],
      ['ALTA', 'no_conforme'],
      ['BAJA', 'con_alarmas'],
      ['CONF', 'conforme'],
    ]);
    expect(r.jornadas[1]).toMatchObject({
      alarmas: 1,
      alarmasEvacuacion: 1,
      primeraLectura: '08:00',
      ultimaLectura: '10:00',
    });
  });

  it('el O₂ por debajo del límite inferior es una alarma de la jornada', async () => {
    await jornada('OX', '2026-10-01', {
      gas: 'O2',
      base: 20.9,
      picoEn: '08:30',
      pico: 19.4,
    });
    const [j] = (await servicio.jornadas({})).jornadas;
    expect(j).toMatchObject({
      estado: 'con_alarmas',
      alarmas: 1,
      alarmasEvacuacion: 0,
    });
  });

  it('no mezcla otro programa ni el gas de prueba', async () => {
    await jornada('MIO', '2026-10-01');
    await jornada('AJENO', '2026-10-01', {
      p: otro,
      picoEn: '09:00',
      pico: 16,
    });
    await jornada('MIO', '2026-10-02', {
      prueba: true,
      picoEn: '09:00',
      pico: 16,
    });
    const r = await servicio.jornadas({});
    expect(r.jornadas.map((j) => [j.equipo, j.fecha, j.estado])).toEqual([
      ['MIO', '2026-10-01', 'conforme'],
    ]);
  });

  it('respeta el rango pedido y rechaza uno de más de 31 días', async () => {
    await jornada('A', '2026-10-01');
    await jornada('A', '2026-10-05');
    const r = await servicio.jornadas({
      desde: '2026-10-02',
      hasta: '2026-10-05',
    });
    expect(r.jornadas.map((j) => j.fecha)).toEqual(['2026-10-05']);
    await expect(
      servicio.jornadas({ desde: '2026-08-01', hasta: '2026-10-05' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('toma el monitorista del registro de seguridad', async () => {
    await jornada('A', '2026-10-01', { usuario: 'Usuario del export' });
    await jornada('B', '2026-10-01', { usuario: 'Usuario del export' });
    await cx`INSERT INTO gas_registro_seguridad VALUES (${programa}, 'A', '2026-10-01', 'Juan Pérez')`;
    const r = await servicio.jornadas({});
    expect(r.jornadas.map((j) => j.trabajador)).toEqual([
      'Juan Pérez',
      'Usuario del export',
    ]);
  });

  it('sin lecturas devuelve una lista vacía sin rango', async () => {
    expect(await servicio.jornadas({})).toEqual({
      desde: null,
      hasta: null,
      jornadas: [],
    });
  });
});
