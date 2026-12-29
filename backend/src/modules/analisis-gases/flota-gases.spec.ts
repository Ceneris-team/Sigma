import { randomUUID } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import * as dotenv from 'dotenv';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { AnalisisDatosService } from './analisis-datos.service';
import { motivosFlota, rangoFlota } from './flota-gases';

dotenv.config({ quiet: true });

describe('HU-23 reglas de flota', () => {
  it.each([
    ['', '2026-10-01'],
    ['2026-02-30', '2026-03-01'],
    ['2026-10-02', '2026-10-01'],
    ['2026-10-01', '2026-11-01'],
  ])('rechaza el rango inválido %s / %s', (d, h) => {
    expect(() => rangoFlota(d, h)).toThrow(BadRequestException);
  });
  it('incluye el último día completo', () => {
    expect(rangoFlota('2026-10-01', '2026-10-01')).toEqual({
      inicio: '2026-10-01T00:00:00',
      fin: '2026-10-02T00:00:00',
    });
  });
  it('calibración por vencer sola no es una excepción', () => {
    expect(
      motivosFlota({
        equipo: 'A',
        gas: 'H2S',
        gases: ['H2S'],
        alarmas: 0,
        horasFueraLimite: 0,
        jornadasSinRegistrar: 0,
        estadoCalibracion: 'por_vencer',
        fechaProximaCalibracion: '2026-10-15',
      }),
    ).toEqual([]);
  });
});

const describeBase = process.env.DATABASE_URL ? describe : describe.skip;
describeBase('HU-23 flota con PostgreSQL y consulta real', () => {
  let admin: ReturnType<typeof postgres>;
  let cx: ReturnType<typeof postgres>;
  let servicio: AnalisisDatosService;
  const esquema = 'qa_hu23_' + randomUUID().replace(/-/g, '');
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
      CREATE TABLE gas_lecturas (programa_id uuid, equipo text, gas text, unidad text, fecha_local timestamp, valor numeric, eventos text[], es_prueba boolean DEFAULT false);
      CREATE TABLE gas_umbrales (programa_id uuid, gas text, limite_inferior numeric, limite_superior numeric, evacuacion numeric);
      CREATE TABLE gas_registro_seguridad (programa_id uuid, equipo text, fecha date);
      CREATE TABLE equipos (id uuid, programa_id uuid, numero_serie text, estado_calibracion text, fecha_proxima_calibracion date);
      CREATE TABLE gas_detectores (id uuid, programa_id uuid, serie text, fecha_vencimiento date);
      CREATE INDEX ON gas_lecturas (programa_id, equipo, gas, fecha_local);
    `);
    servicio = Object.assign(
      Object.create(AnalisisDatosService.prototype) as AnalisisDatosService,
      { db: drizzle(cx), programaId: () => Promise.resolve(programa) },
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
      'TRUNCATE gas_lecturas, gas_umbrales, gas_registro_seguridad, equipos, gas_detectores',
    );
    await cx`INSERT INTO gas_umbrales VALUES (${programa}, 'H2S', NULL, 10, 15), (${programa}, 'O2', 19.5, 23.5, NULL), (${otro}, 'H2S', NULL, 10, 15)`;
  });
  async function lectura(
    equipo: string,
    t: string,
    valor = 1,
    gas = 'H2S',
    p = programa,
    prueba = false,
  ) {
    await cx`INSERT INTO gas_lecturas (programa_id, equipo, gas, unidad, fecha_local, valor, es_prueba) VALUES (${p}, ${equipo}, ${gas}, 'ppm', ${t}, ${valor}, ${prueba})`;
  }
  async function normal(equipo: string, estado = 'vigente') {
    await lectura(equipo, '2026-10-01 08:00');
    await cx`INSERT INTO gas_registro_seguridad VALUES (${programa}, ${equipo}, '2026-10-01')`;
    await cx`INSERT INTO equipos VALUES (${randomUUID()}, ${programa}, ${equipo}, ${estado}, '2026-12-01')`;
  }
  const consultar = (soloExcepciones = false) =>
    servicio.flota({
      desde: '2026-10-01',
      hasta: '2026-10-01',
      soloExcepciones,
    });

  it('devuelve una fila por detector, motivos y filtro; combina gases sin duplicar tiempo', async () => {
    await normal('NORMAL');
    await normal('POR-VENCER', 'por_vencer');
    for (const [t, h2s, o2] of [
      ['08:00', 12, 19],
      ['08:05', 12, 19],
      ['08:10', 1, 21],
    ] as const) {
      await lectura('MULTIPLE', '2026-10-01 ' + t, h2s);
      await lectura('MULTIPLE', '2026-10-01 ' + t, o2, 'O2');
    }
    await cx`INSERT INTO equipos VALUES (${randomUUID()}, ${programa}, 'MULTIPLE', 'vigente', '2026-09-30')`;
    await lectura('SIN-CERTIFICADO', '2026-10-01 10:00');
    const todos = await consultar();
    expect(todos.totalEquipos).toBe(4);
    expect(todos.equiposConExcepciones).toBe(2);
    const multiple = todos.equipos.find((e) => e.equipo === 'MULTIPLE')!;
    expect(multiple.alarmas).toBe(2);
    expect(multiple.horasFueraLimite).toBeCloseTo(10 / 60);
    expect(multiple.jornadasSinRegistrar).toBe(1);
    expect(multiple.motivos).toEqual([
      'alarmas',
      'fuera_limite',
      'sin_registro',
      'calibracion_vencida',
    ]);
    const filtrados = await consultar(true);
    expect(filtrados.equipos.map((e) => e.equipo)).toEqual([
      'MULTIPLE',
      'SIN-CERTIFICADO',
    ]);
  });
  it.each([true, false])(
    'CP-586: incluye excepciones sin lecturas, sin duplicar ni mezclar programas (filtro %s)',
    async (solo) => {
      await normal('NORMAL');
      await cx`INSERT INTO gas_detectores VALUES
      (${randomUUID()}, ${programa}, 'SS23-PARADO', '2026-07-01'),
      (${randomUUID()}, ${programa}, 'SIN-CERT', NULL),
      (${randomUUID()}, ${programa}, 'VIGENTE', '2027-01-01'),
      (${randomUUID()}, ${randomUUID()}, 'AJENO', NULL)`;
      await cx`INSERT INTO equipos VALUES
      (${randomUUID()}, ${programa}, ' ss23-parado ', 'vigente', '2027-01-01'),
      (${randomUUID()}, ${programa}, 'INV', 'vencida', NULL),
      (${randomUUID()}, ${programa}, 'vigente', 'vencida', NULL)`;
      const r = await consultar(solo);
      expect(r).toMatchObject({ totalEquipos: 4, equiposConExcepciones: 3 });
      expect(r.equipos).toHaveLength(solo ? 3 : 4);
      expect(r.equipos).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            equipo: 'SS23-PARADO',
            motivos: ['calibracion_vencida'],
            gases: [],
            alarmas: 0,
            horasFueraLimite: 0,
            jornadasSinRegistrar: 0,
          }),
          expect.objectContaining({
            equipo: 'SIN-CERT',
            motivos: ['sin_certificado'],
          }),
          expect.objectContaining({
            equipo: 'INV',
            motivos: ['calibracion_vencida'],
          }),
        ]),
      );
    },
  );

  it('sin excepciones el filtro devuelve vacío y conserva el total de equipos', async () => {
    await normal('A');
    expect(await consultar(true)).toMatchObject({
      totalEquipos: 1,
      equiposConExcepciones: 0,
      equipos: [],
    });
  });
  it('usa la calibración del catálogo de detectores antes que el inventario general', async () => {
    await normal('A');
    await cx`INSERT INTO gas_detectores VALUES (${randomUUID()},${programa},' a ','2026-09-01')`;
    const resultado = await consultar(true);
    expect(resultado.equipos[0]).toMatchObject({
      equipo: 'A',
      estadoCalibracion: 'vencida',
      motivos: ['calibracion_vencida'],
    });
  });
  it('no mezcla espacios, no incluye bump ni equipos fuera del periodo', async () => {
    await normal('A');
    await lectura('OTRO', '2026-10-01 10:00', 20, 'H2S', otro);
    await lectura('BUMP', '2026-10-01 10:00', 20, 'H2S', programa, true);
    await lectura('FUERA', '2026-10-02 00:00');
    expect((await consultar()).equipos.map((e) => e.equipo)).toEqual(['A']);
  });
  it('recorta una alarma que cruza el comienzo del periodo', async () => {
    await lectura('BORDE', '2026-09-30 23:58', 12);
    await lectura('BORDE', '2026-10-01 00:00', 12);
    await lectura('BORDE', '2026-10-01 00:02', 1);
    const d = (await consultar()).equipos[0];
    expect(d.alarmas).toBe(1);
    expect(d.horasFueraLimite).toBeCloseTo(2 / 60);
  });
  it('días sin registro se cuentan una vez aunque haya varios gases', async () => {
    await lectura('A', '2026-10-01 10:00');
    await lectura('A', '2026-10-01 10:00', 21, 'O2');
    await lectura('A', '2026-10-02 10:00');
    const d = (
      await servicio.flota({ desde: '2026-10-01', hasta: '2026-10-02' })
    ).equipos[0];
    expect(d.jornadasSinRegistrar).toBe(2);
    await cx`INSERT INTO gas_registro_seguridad VALUES (${programa}, 'A', '2026-10-01')`;
    expect(
      (await servicio.flota({ desde: '2026-10-01', hasta: '2026-10-02' }))
        .equipos[0].jornadasSinRegistrar,
    ).toBe(1);
  });
  it('resume 160 detectores y devuelve todos sin cargar sus series', async () => {
    await cx`INSERT INTO gas_lecturas (programa_id, equipo, gas, unidad, fecha_local, valor)
      SELECT ${programa}::uuid, 'D-' || n, 'H2S', 'ppm', '2026-10-01 06:00'::timestamp + m * interval '5 minutes', 1 FROM generate_series(1,160) n CROSS JOIN generate_series(0,143) m`;
    const resultado = await consultar();
    expect(resultado.totalEquipos).toBe(160);
    expect(new Set(resultado.equipos.map((e) => e.equipo)).size).toBe(160);
  });
});
