import { randomUUID } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import * as dotenv from 'dotenv';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { AnalisisDatosService } from './analisis-datos.service';
import {
  armarJornadas,
  estadoJornada,
  excesoTwa,
  filtrarJornadas,
  gasCritico,
  type AlarmaJornada,
  type FilaGasJornada,
} from './jornadas/analisis-datos-veredicto';

dotenv.config({ quiet: true });

/** Una alarma de H₂S de un día. */
function alarma(
  equipo: string,
  fecha: string,
  nivel: 'alta' | 'baja',
  extra: Partial<AlarmaJornada> = {},
): AlarmaJornada {
  return {
    equipo,
    fecha,
    nivel,
    gas: 'H2S',
    unidad: 'ppm',
    sentido: 'sobre',
    umbral: nivel === 'alta' ? 15 : 10,
    pico: nivel === 'alta' ? 18 : 12,
    pico_en: `${fecha}T09:00:00`,
    ...extra,
  };
}

/** Un gas de un día con una hora entera medida cada 5 min. */
function gas(
  equipo: string,
  fecha: string,
  nombre: string,
  extra: Partial<FilaGasJornada> = {},
): FilaGasJornada {
  const o2 = nombre === 'O2';
  return {
    equipo,
    fecha,
    gas: nombre,
    unidad: o2 ? '%vol' : 'ppm',
    maximo: o2 ? 20.9 : 1,
    maximo_en: `${fecha}T08:00:00`,
    minimo: o2 ? 20.8 : 0,
    minimo_en: `${fecha}T09:00:00`,
    limite_inferior: o2 ? 19.5 : null,
    limite_superior: o2 ? 23.5 : 10,
    evacuacion: o2 ? null : 15,
    inicio: `${fecha}T06:00:00`,
    fin: `${fecha}T14:00:00`,
    // 1 ppm (o 20.9 %vol) durante las 8 h medidas.
    dosis: (o2 ? 20.9 : 1) * 480 * 60,
    limite_twa: o2 ? null : 10,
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
      [alarma('A', '2026-10-01', 'alta'), alarma('A', '2026-10-01', 'baja')],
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
    expect(jornadas.map((j) => [j.trabajador, j.trabajadorOrigen])).toEqual([
      ['Juan Pérez', 'registro'],
      ['Ana Q.', 'export'],
      [null, null],
    ]);
  });
});

describe('HU-08 TWA de la jornada en el veredicto', () => {
  /** H₂S a `ppm` constantes durante `min` minutos medidos. */
  const h2s = (ppm: number, min = 480, extra: Partial<FilaGasJornada> = {}) =>
    gas('A', '2026-10-01', 'H2S', {
      maximo: ppm,
      dosis: ppm * min * 60,
      periodo_min: min,
      cobertura_min: min,
      limite_twa: 5,
      ...extra,
    });

  it('un TWA confiable sobre el límite es un exceso, con el mismo valor que el KPI', () => {
    expect(excesoTwa(h2s(6))).toEqual({
      gas: 'H2S',
      unidad: 'ppm',
      valor: 6,
      hora: '2026-10-01T14:00:00',
      limite: 5,
      tipoLimite: 'twa',
      sentido: 'sobre',
      porcentaje: 120,
    });
  });

  it('igual al límite, no confiable, sin límite o en O₂ no es exceso', () => {
    expect(excesoTwa(h2s(5))).toBeNull();
    // 5 h medidas: el TWA no es confiable (pide 6 h).
    expect(excesoTwa(h2s(9, 300))).toBeNull();
    expect(excesoTwa(h2s(6, 480, { limite_twa: null }))).toBeNull();
    expect(
      excesoTwa(gas('A', '2026-10-01', 'O2', { limite_twa: 5 })),
    ).toBeNull();
  });

  it('el límite se ajusta a un turno largo: 12 h a 3 ppm superan un TWA de 5', () => {
    // Brief & Scala con 12 h: factor 0.5 → límite 2.5 ppm.
    expect(excesoTwa(h2s(3, 720))).toMatchObject({
      valor: 3,
      limite: 2.5,
      tipoLimite: 'twa',
    });
  });

  it('sin alarmas, un TWA excedido hace la jornada no conforme', () => {
    expect(estadoJornada([], [], ['H2S'])).toBe('no_conforme');
    const [j] = armarJornadas([h2s(6)], [], []);
    expect(j).toMatchObject({
      estado: 'no_conforme',
      gasesTwaExcedido: ['H2S'],
      gasCritico: { gas: 'H2S', tipoLimite: 'twa', valor: 6, limite: 5 },
    });
  });

  it('el TWA excedido pasa delante de una alarma del punto de ajuste, no de una de evacuación', () => {
    const baja = alarma('A', '2026-10-01', 'baja');
    const alta = alarma('A', '2026-10-01', 'alta');
    expect(gasCritico([h2s(6)], [baja])).toMatchObject({ tipoLimite: 'twa' });
    expect(gasCritico([h2s(6)], [baja, alta])).toMatchObject({
      tipoLimite: 'evacuacion',
    });
  });
});

describe('HU-08 gas crítico de la jornada (SIG-375)', () => {
  it('con alarmas manda la de evacuación, con su pico frente al nivel de evacuación', () => {
    const g = gasCritico(
      [gas('A', '2026-10-01', 'H2S'), gas('A', '2026-10-01', 'O2')],
      [
        alarma('A', '2026-10-01', 'baja', {
          gas: 'O2',
          unidad: '%vol',
          sentido: 'bajo',
          umbral: 19.5,
          pico: 17,
        }),
        alarma('A', '2026-10-01', 'alta', {
          pico: 16.5,
          pico_en: '2026-10-01T10:15:00',
        }),
      ],
    );
    expect(g).toEqual({
      gas: 'H2S',
      unidad: 'ppm',
      valor: 16.5,
      hora: '2026-10-01T10:15:00',
      limite: 15,
      tipoLimite: 'evacuacion',
      sentido: 'sobre',
      porcentaje: 110,
    });
  });

  it('entre alarmas del mismo nivel elige la que más se pasó; el O₂ cuenta hacia abajo', () => {
    const g = gasCritico(
      [gas('A', '2026-10-01', 'H2S'), gas('A', '2026-10-01', 'O2')],
      [
        alarma('A', '2026-10-01', 'baja', { pico: 10.5 }),
        alarma('A', '2026-10-01', 'baja', {
          gas: 'O2',
          unidad: '%vol',
          sentido: 'bajo',
          umbral: 19.5,
          pico: 18,
        }),
      ],
    );
    expect(g).toMatchObject({
      gas: 'O2',
      valor: 18,
      limite: 19.5,
      tipoLimite: 'inferior',
      sentido: 'bajo',
      porcentaje: 108.3,
    });
  });

  it('sin alarmas elige el tóxico más cerca de su límite y no el O₂', () => {
    const g = gasCritico(
      [
        gas('A', '2026-10-01', 'O2'),
        gas('A', '2026-10-01', 'H2S', {
          maximo: 3.2,
          maximo_en: '2026-10-01T11:00:00',
        }),
        gas('A', '2026-10-01', 'SO2', { maximo: 0.4, limite_superior: 2 }),
      ],
      [],
    );
    expect(g).toEqual({
      gas: 'H2S',
      unidad: 'ppm',
      valor: 3.2,
      hora: '2026-10-01T11:00:00',
      limite: 10,
      tipoLimite: 'superior',
      sentido: 'sobre',
      porcentaje: 32,
    });
  });

  it('con solo O₂ toma su mínimo frente al límite inferior', () => {
    expect(gasCritico([gas('A', '2026-10-01', 'O2')], [])).toMatchObject({
      gas: 'O2',
      valor: 20.8,
      limite: 19.5,
      tipoLimite: 'inferior',
      sentido: 'bajo',
    });
  });

  it('un gas sin límites configurados sale sin porcentaje', () => {
    expect(
      gasCritico(
        [
          gas('A', '2026-10-01', 'CO', {
            maximo: 7,
            limite_superior: null,
            evacuacion: null,
          }),
        ],
        [],
      ),
    ).toMatchObject({
      gas: 'CO',
      valor: 7,
      limite: null,
      tipoLimite: null,
      porcentaje: null,
    });
  });
});

describe('HU-08 filtros de fecha, equipo y trabajador (SIG-376)', () => {
  const jornadas = armarJornadas(
    [
      gas('QA-1', '2026-10-01', 'H2S', { usuario: 'Ana Torres' }),
      gas('QA-2', '2026-10-01', 'H2S', { usuario: 'Luis Rojas' }),
      gas('QA-1', '2026-10-02', 'H2S', { usuario: 'Luis Rojas' }),
      gas('QA-3', '2026-10-02', 'H2S'),
    ],
    [],
    [],
  );

  it('sin filtros devuelve todo y las opciones ordenadas, sin trabajadores vacíos', () => {
    const r = filtrarJornadas(jornadas, {});
    expect(r.jornadas).toHaveLength(4);
    expect(r.equipos).toEqual(['QA-1', 'QA-2', 'QA-3']);
    expect(r.trabajadores).toEqual(['Ana Torres', 'Luis Rojas']);
  });

  it('filtra por equipo exacto y conserva todas las opciones', () => {
    const r = filtrarJornadas(jornadas, { equipo: 'QA-1' });
    expect(r.jornadas.map((j) => [j.equipo, j.fecha])).toEqual([
      ['QA-1', '2026-10-02'],
      ['QA-1', '2026-10-01'],
    ]);
    expect(r.equipos).toEqual(['QA-1', 'QA-2', 'QA-3']);
  });

  it('filtra por trabajador sin distinguir mayúsculas ni espacios', () => {
    const r = filtrarJornadas(jornadas, { trabajador: '  luis ROJAS ' });
    expect(r.jornadas.map((j) => j.equipo)).toEqual(['QA-1', 'QA-2']);
  });

  it('combina equipo y trabajador; sin coincidencias, lista vacía', () => {
    expect(
      filtrarJornadas(jornadas, { equipo: 'QA-2', trabajador: 'Luis Rojas' })
        .jornadas,
    ).toHaveLength(1);
    expect(
      filtrarJornadas(jornadas, { equipo: 'QA-3', trabajador: 'Ana Torres' })
        .jornadas,
    ).toEqual([]);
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
      CREATE TABLE gas_umbrales (programa_id uuid, gas text, limite_inferior numeric, limite_superior numeric, evacuacion numeric, twa numeric);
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
    await cx`INSERT INTO gas_umbrales VALUES (${programa}, 'H2S', NULL, 10, 15, 10), (${programa}, 'O2', 19.5, 23.5, NULL, NULL)`;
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
    // SS-19: una jornada conforme debe alcanzar también la cobertura del TWA.
    await jornada('CONF', '2026-10-01', { minutos: 480 });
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
    expect(r.jornadas[1].gasCritico).toMatchObject({
      gas: 'H2S',
      valor: 16,
      limite: 15,
      tipoLimite: 'evacuacion',
      hora: '2026-10-03T09:00:00',
    });
    expect(r.jornadas[3].gasCritico).toMatchObject({
      gas: 'H2S',
      valor: 1,
      limite: 10,
      porcentaje: 10,
    });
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
    await jornada('MIO', '2026-10-01', { minutos: 480 });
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

  it('filtra por fecha, equipo y trabajador contra la base', async () => {
    await jornada('A', '2026-10-01', { usuario: 'Ana Torres' });
    await jornada('B', '2026-10-01', { usuario: 'Luis Rojas' });
    await jornada('A', '2026-10-03', { usuario: 'Luis Rojas' });
    const porFecha = await servicio.jornadas({
      desde: '2026-10-01',
      hasta: '2026-10-01',
    });
    expect(porFecha.jornadas.map((j) => j.equipo)).toEqual(['A', 'B']);
    const porEquipo = await servicio.jornadas({ equipo: 'A' });
    expect(porEquipo.jornadas.map((j) => j.fecha)).toEqual([
      '2026-10-03',
      '2026-10-01',
    ]);
    expect(porEquipo.equipos).toEqual(['A', 'B']);
    const porTrabajador = await servicio.jornadas({ trabajador: 'luis rojas' });
    expect(porTrabajador.jornadas.map((j) => [j.equipo, j.fecha])).toEqual([
      ['A', '2026-10-03'],
      ['B', '2026-10-01'],
    ]);
    expect(porTrabajador.trabajadores).toEqual(['Ana Torres', 'Luis Rojas']);
  });

  it('un turno de 8 h sobre el TWA sin ninguna alarma sale no conforme', async () => {
    await cx`UPDATE gas_umbrales SET twa = 5 WHERE gas = 'H2S'`;
    await jornada('SOBRE', '2026-10-01', { base: 6, minutos: 480 });
    await jornada('BAJO', '2026-10-01', { base: 4, minutos: 480 });
    const r = await servicio.jornadas({});
    expect(r.jornadas.map((j) => [j.equipo, j.estado, j.alarmas])).toEqual([
      ['BAJO', 'conforme', 0],
      ['SOBRE', 'no_conforme', 0],
    ]);
    expect(r.jornadas[1].gasCritico).toEqual({
      gas: 'H2S',
      unidad: 'ppm',
      valor: 6,
      hora: '2026-10-01T16:00:00',
      limite: 5,
      tipoLimite: 'twa',
      sentido: 'sobre',
      porcentaje: 120,
    });
  });

  it('toma el monitorista del registro de seguridad', async () => {
    await jornada('A', '2026-10-01', { usuario: 'Usuario del export' });
    await jornada('B', '2026-10-01', { usuario: 'Usuario del export' });
    await cx`INSERT INTO gas_registro_seguridad VALUES (${programa}, 'A', '2026-10-01', 'Juan Pérez')`;
    const r = await servicio.jornadas({});
    expect(r.jornadas.map((j) => [j.trabajador, j.trabajadorOrigen])).toEqual([
      ['Juan Pérez', 'registro'],
      ['Usuario del export', 'export'],
    ]);
  });

  it('sin lecturas devuelve una lista vacía sin rango', async () => {
    expect(await servicio.jornadas({})).toEqual({
      desde: null,
      hasta: null,
      jornadas: [],
      equipos: [],
      trabajadores: [],
    });
  });
});
