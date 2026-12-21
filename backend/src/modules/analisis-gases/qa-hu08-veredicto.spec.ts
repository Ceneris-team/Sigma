/**
 * SIG-377 · QA de HU-08 (SIG-77) «Consultar el veredicto de cada jornada».
 *
 * Pruebas de QA, aparte de las de desarrollo (`analisis-datos-veredicto.spec.ts`):
 * van contra la consulta real en PostgreSQL (esquema temporal) y miran los
 * bordes de cada regla. Sin `DATABASE_URL` solo corre el bloque del controlador.
 *
 * CP-161 · CA-1/CA-2: las 6 jornadas de la siembra de QA (los 4 estados).
 * CP-162 · CA-1: bordes y precedencia del estado.
 * CP-163 · CA-2: gas crítico y valor frente al límite.
 * CP-164 · CA-2: trabajador y su origen.
 * CP-165 · CA-4: filtros de equipo y trabajador contra la base.
 * CP-166 · CA-4: rango de fechas y errores 400.
 * CP-167 · CA-1: alarma que cruza la medianoche.
 * CP-168 · Transversal: aislamiento por espacio y lecturas de prueba.
 * NF-13 · Medición informativa de volumen (solo con QA_HU08_VOLUMEN).
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { BadRequestException } from '@nestjs/common';
import * as dotenv from 'dotenv';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { AnalisisDatosService } from './analisis-datos.service';
import { AnalisisDatosController } from './analisis-datos.controller';

dotenv.config({ quiet: true });

describe('CP-166 · el controlador rechaza parámetros que no son texto', () => {
  const llamadas: unknown[] = [];
  // Sin Nest: el servicio es privado, así que se coloca aparte del tipo.
  const controlador = Object.create(
    AnalisisDatosController.prototype,
  ) as AnalisisDatosController;
  Object.assign(controlador, {
    analisisDatosService: {
      jornadas: (p: unknown) => {
        llamadas.push(p);
        return Promise.resolve(p);
      },
    },
  });

  it('un parámetro repetido (?desde=a&desde=b) da 400 y no llega al servicio', () => {
    expect(() =>
      controlador.jornadas(
        ['2026-10-01', '2026-10-02'] as unknown as string,
        undefined,
        undefined,
        undefined,
      ),
    ).toThrow(new BadRequestException('desde debe ser un texto.'));
    expect(llamadas).toHaveLength(0);
  });

  it('recorta espacios y manda vacío como ausente', async () => {
    await controlador.jornadas(' 2026-10-01 ', '', '  ', ' Ana ');
    expect(llamadas.at(-1)).toEqual({
      desde: '2026-10-01',
      hasta: undefined,
      equipo: undefined,
      trabajador: 'Ana',
    });
  });
});

const describeBase = process.env.DATABASE_URL ? describe : describe.skip;
describeBase('SIG-377 · HU-08 contra PostgreSQL', () => {
  let admin: ReturnType<typeof postgres>;
  let cx: ReturnType<typeof postgres>;
  let servicio: AnalisisDatosService;
  const esquema = 'qa_sig377_' + randomUUID().replace(/-/g, '');
  const programa = randomUUID();
  const otro = randomUUID();

  beforeAll(async () => {
    admin = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
    await admin`CREATE SCHEMA ${admin(esquema)}`;
    cx = postgres(process.env.DATABASE_URL!, {
      max: 1,
      onnotice: () => {},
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
      'TRUNCATE gas_lecturas, gas_umbrales, gas_registro_seguridad',
    );
    // Los mismos umbrales que la siembra de QA (SSOst0026 §6.1.5.A).
    await cx`INSERT INTO gas_umbrales VALUES
      (${programa}, 'H2S', NULL, 10, 15, 10), (${programa}, 'O2', 19.5, 23.5, NULL, NULL),
      (${otro}, 'H2S', NULL, 10, 15, 10)`;
  });

  /**
   * `cuantas` lecturas cada 5 min desde `inicio` (`YYYY-MM-DD HH:mm`);
   * `picos` = { índice: valor }. Igual que `sembrar.cjs` de playwright_hu08.
   */
  async function lecturas(
    equipo: string,
    inicio: string,
    gas: string,
    base: number,
    cuantas: number,
    picos: Record<number, number> = {},
    o: { usuario?: string | null; p?: string; prueba?: boolean } = {},
  ) {
    const filas = Array.from({ length: cuantas }, (_, i) => ({
      programa_id: o.p ?? programa,
      equipo,
      gas,
      unidad: gas === 'O2' ? '%vol' : 'ppm',
      fecha_local: new Date(
        Date.parse(`${inicio.replace(' ', 'T')}:00Z`) + i * 300_000,
      )
        .toISOString()
        .slice(0, 19)
        .replace('T', ' '),
      valor: picos[i] ?? base,
      usuario: o.usuario ?? null,
      es_prueba: o.prueba ?? false,
    }));
    await cx`INSERT INTO gas_lecturas ${cx(filas, 'programa_id', 'equipo', 'gas', 'unidad', 'fecha_local', 'valor', 'usuario', 'es_prueba')}`;
  }
  const registro = (
    equipo: string,
    fecha: string,
    monitorista: string | null,
    p = programa,
  ) =>
    cx`INSERT INTO gas_registro_seguridad VALUES (${p}, ${equipo}, ${fecha}, ${monitorista})`;

  /** Las 6 jornadas de `playwright_hu08/sembrar.cjs`. */
  async function siembraQa() {
    await lecturas('QA-0801', '2026-10-01 08:00', 'H2S', 1.2, 25, { 10: 3.4 });
    await lecturas('QA-0801', '2026-10-01 08:00', 'O2', 20.9, 25);
    await registro('QA-0801', '2026-10-01', 'Ana Torres');
    await lecturas(
      'QA-0802',
      '2026-10-01 08:00',
      'H2S',
      2,
      25,
      { 12: 12.5, 13: 11 },
      { usuario: 'Luis Rojas' },
    );
    await lecturas(
      'QA-0802',
      '2026-10-01 08:00',
      'O2',
      20.8,
      25,
      {},
      { usuario: 'Luis Rojas' },
    );
    await lecturas('QA-0801', '2026-10-02 08:00', 'H2S', 2, 25, {
      8: 9,
      9: 17.8,
      10: 12,
    });
    await lecturas('QA-0801', '2026-10-02 08:00', 'O2', 20.9, 25);
    await registro('QA-0801', '2026-10-02', 'Ana Torres');
    await lecturas(
      'QA-0803',
      '2026-10-02 08:00',
      'H2S',
      0.5,
      7,
      {},
      { usuario: 'Carlos Díaz' },
    );
    await lecturas(
      'QA-0803',
      '2026-10-02 08:00',
      'O2',
      20.9,
      25,
      {},
      { usuario: 'Carlos Díaz' },
    );
    await lecturas(
      'QA-0802',
      '2026-10-03 08:00',
      'H2S',
      0.8,
      25,
      {},
      { usuario: 'Luis Rojas' },
    );
    await lecturas(
      'QA-0802',
      '2026-10-03 08:00',
      'O2',
      20.9,
      25,
      { 6: 19.3 },
      { usuario: 'Luis Rojas' },
    );
    await lecturas(
      'QA-0804',
      '2026-10-03 08:00',
      'H2S',
      6,
      145,
      {},
      { usuario: 'Marta Quispe' },
    );
    await lecturas(
      'QA-0804',
      '2026-10-03 08:00',
      'O2',
      20.9,
      145,
      {},
      { usuario: 'Marta Quispe' },
    );
  }

  describe('CP-161 · CA-1/CA-2: las 6 jornadas de la siembra de QA', () => {
    it('cada jornada sale con su estado, de la más reciente a la más antigua', async () => {
      await siembraQa();
      const r = await servicio.jornadas({});
      expect([r.desde, r.hasta]).toEqual(['2026-09-03', '2026-10-03']);
      expect(r.jornadas.map((j) => [j.fecha, j.equipo, j.estado])).toEqual([
        ['2026-10-03', 'QA-0802', 'con_alarmas'],
        ['2026-10-03', 'QA-0804', 'no_conforme'],
        ['2026-10-02', 'QA-0801', 'no_conforme'],
        ['2026-10-02', 'QA-0803', 'incompleta'],
        // SS-19: dos horas sin alarmas no bastan para el TWA (360 min).
        ['2026-10-01', 'QA-0801', 'incompleta'],
        ['2026-10-01', 'QA-0802', 'con_alarmas'],
      ]);
    });

    it('gas crítico, valor frente al límite y trabajador de cada jornada', async () => {
      await siembraQa();
      const j = Object.fromEntries(
        (await servicio.jornadas({})).jornadas.map((x) => [
          `${x.fecha} ${x.equipo}`,
          x,
        ]),
      );
      expect(j['2026-10-01 QA-0801']).toMatchObject({
        trabajador: 'Ana Torres',
        trabajadorOrigen: 'registro',
        alarmas: 0,
        gasCritico: {
          gas: 'H2S',
          valor: 3.4,
          limite: 10,
          tipoLimite: 'superior',
          porcentaje: 34,
        },
      });
      expect(j['2026-10-01 QA-0802']).toMatchObject({
        trabajador: 'Luis Rojas',
        trabajadorOrigen: 'export',
        alarmasEvacuacion: 0,
        gasCritico: {
          gas: 'H2S',
          valor: 12.5,
          limite: 10,
          tipoLimite: 'superior',
          hora: '2026-10-01T09:00:00',
          porcentaje: 125,
        },
      });
      expect(j['2026-10-02 QA-0801']).toMatchObject({
        trabajador: 'Ana Torres',
        alarmasEvacuacion: 1,
        gasCritico: {
          gas: 'H2S',
          valor: 17.8,
          limite: 15,
          tipoLimite: 'evacuacion',
          hora: '2026-10-02T08:45:00',
        },
      });
      expect(j['2026-10-02 QA-0803']).toMatchObject({
        trabajador: 'Carlos Díaz',
        trabajadorOrigen: 'export',
        alarmas: 0,
        gasesIncompletos: ['H2S'],
        gasCritico: { gas: 'H2S', valor: 0.5, limite: 10, porcentaje: 5 },
      });
      expect(j['2026-10-03 QA-0802']).toMatchObject({
        alarmas: 1,
        alarmasEvacuacion: 0,
        gasCritico: {
          gas: 'O2',
          valor: 19.3,
          limite: 19.5,
          tipoLimite: 'inferior',
          sentido: 'bajo',
          hora: '2026-10-03T08:30:00',
        },
      });
      expect(j['2026-10-03 QA-0804']).toMatchObject({
        trabajador: 'Marta Quispe',
        alarmas: 0,
        gasesTwaExcedido: ['H2S'],
        gasCritico: {
          gas: 'H2S',
          valor: 6,
          limite: 5,
          tipoLimite: 'twa',
          sentido: 'sobre',
          porcentaje: 120,
        },
      });
    });
  });

  describe('CP-162 · CA-1: bordes y precedencia del estado', () => {
    it('tocar el punto de ajuste (10) ya es alarma; 9,9 no', async () => {
      await lecturas('TOCA', '2026-10-01 08:00', 'H2S', 1, 25, { 5: 10 });
      await lecturas('CASI', '2026-10-01 08:00', 'H2S', 1, 25, { 5: 9.9 });
      const r = await servicio.jornadas({});
      expect(r.jornadas.map((j) => [j.equipo, j.estado])).toEqual([
        ['CASI', 'incompleta'],
        ['TOCA', 'con_alarmas'],
      ]);
    });

    it('tocar la evacuación (15) es no conforme; 14,9 se queda en con alarmas', async () => {
      await lecturas('EVAC', '2026-10-01 08:00', 'H2S', 1, 25, { 5: 15 });
      await lecturas('CASI', '2026-10-01 08:00', 'H2S', 1, 25, { 5: 14.9 });
      const r = await servicio.jornadas({});
      expect(
        r.jornadas.map((j) => [j.equipo, j.estado, j.alarmasEvacuacion]),
      ).toEqual([
        ['CASI', 'con_alarmas', 0],
        ['EVAC', 'no_conforme', 1],
      ]);
    });

    it('60 min permiten indicadores, pero 60 y 55 min no bastan para un TWA confiable', async () => {
      await lecturas('HORA', '2026-10-01 08:00', 'H2S', 1, 13); // 08:00–09:00
      await lecturas('CORTA', '2026-10-01 08:00', 'H2S', 1, 12); // 08:00–08:55
      const r = await servicio.jornadas({});
      expect(
        r.jornadas.map((j) => [j.equipo, j.estado, j.gasesIncompletos]),
      ).toEqual([
        ['CORTA', 'incompleta', ['H2S']],
        ['HORA', 'incompleta', ['H2S']],
      ]);
    });

    it('una alarma pesa más que una medición corta', async () => {
      await lecturas('CORTA', '2026-10-01 08:00', 'H2S', 1, 6, { 2: 11 });
      const [j] = (await servicio.jornadas({})).jornadas;
      expect(j).toMatchObject({
        estado: 'con_alarmas',
        gasesIncompletos: ['H2S'],
      });
    });

    it('TWA igual a su límite es conforme; un poco por encima, no conforme (> estricto)', async () => {
      await cx`UPDATE gas_umbrales SET twa = 5 WHERE gas = 'H2S'`;
      await lecturas('IGUAL', '2026-10-01 06:00', 'H2S', 5, 97); // 8 h exactas
      await lecturas('SOBRE', '2026-10-01 06:00', 'H2S', 5.01, 97);
      const r = await servicio.jornadas({});
      expect(r.jornadas.map((j) => [j.equipo, j.estado, j.alarmas])).toEqual([
        ['IGUAL', 'conforme', 0],
        ['SOBRE', 'no_conforme', 0],
      ]);
    });

    it('TWA excedido más alarma baja: no conforme y el crítico es el TWA', async () => {
      await cx`UPDATE gas_umbrales SET twa = 5 WHERE gas = 'H2S'`;
      await lecturas('A', '2026-10-01 06:00', 'H2S', 6, 97, { 40: 11 });
      const [j] = (await servicio.jornadas({})).jornadas;
      expect(j).toMatchObject({
        estado: 'no_conforme',
        alarmas: 1,
        alarmasEvacuacion: 0,
      });
      expect(j.gasCritico).toMatchObject({ tipoLimite: 'twa', limite: 5 });
    });

    it('TWA excedido más evacuación: el crítico es la evacuación', async () => {
      await cx`UPDATE gas_umbrales SET twa = 5 WHERE gas = 'H2S'`;
      await lecturas('A', '2026-10-01 06:00', 'H2S', 6, 97, { 40: 16 });
      const [j] = (await servicio.jornadas({})).jornadas;
      expect(j.estado).toBe('no_conforme');
      expect(j.gasesTwaExcedido).toEqual(['H2S']);
      expect(j.gasCritico).toMatchObject({
        tipoLimite: 'evacuacion',
        valor: 16,
        limite: 15,
      });
    });

    it('un TWA no confiable (cadencia de 10 min) no hace la jornada no conforme', async () => {
      await cx`UPDATE gas_umbrales SET twa = 5 WHERE gas = 'H2S'`;
      // 8 h a 6 ppm, pero una lectura cada 10 min: cadencia sobre el máximo de 5.
      const filas = Array.from({ length: 49 }, (_, i) => i);
      for (const i of filas)
        await cx`INSERT INTO gas_lecturas (programa_id, equipo, gas, unidad, fecha_local, valor)
          VALUES (${programa}, 'LENTO', 'H2S', 'ppm', ${'2026-10-01 06:00'}::timestamp + ${i * 10} * interval '1 minute', 6)`;
      const [j] = (await servicio.jornadas({})).jornadas;
      expect(j).toMatchObject({
        estado: 'incompleta',
        gasesTwaExcedido: [],
        gasesIncompletos: ['H2S'],
      });
    });
  });

  describe('CP-163 · CA-2: gas crítico y valor frente al límite', () => {
    it('sin alarmas elige el tóxico aunque el O₂ esté más cerca de su límite', async () => {
      await lecturas('A', '2026-10-01 08:00', 'H2S', 1, 25);
      await lecturas('A', '2026-10-01 08:00', 'O2', 20.9, 25, { 3: 23.4 });
      const [j] = (await servicio.jornadas({})).jornadas;
      expect(j.gasCritico).toMatchObject({
        gas: 'H2S',
        valor: 1,
        limite: 10,
        porcentaje: 10,
      });
    });

    it('con solo O₂ toma su mínimo frente al límite inferior', async () => {
      await lecturas('A', '2026-10-01 08:00', 'O2', 20.9, 25, { 7: 20.1 });
      const [j] = (await servicio.jornadas({})).jornadas;
      expect(j.gasCritico).toMatchObject({
        gas: 'O2',
        valor: 20.1,
        limite: 19.5,
        tipoLimite: 'inferior',
        sentido: 'bajo',
      });
    });

    it('entre dos alarmas de evacuación gana la que más se pasó', async () => {
      await lecturas('A', '2026-10-01 08:00', 'H2S', 1, 25, {
        3: 16,
        15: 22.5,
      });
      const [j] = (await servicio.jornadas({})).jornadas;
      expect(j.alarmasEvacuacion).toBe(2);
      expect(j.gasCritico).toMatchObject({
        valor: 22.5,
        limite: 15,
        porcentaje: 150,
        hora: '2026-10-01T09:15:00',
      });
    });

    it('un gas sin umbral configurado sale sin límite ni porcentaje', async () => {
      await lecturas('A', '2026-10-01 08:00', 'CO', 4, 25);
      const [j] = (await servicio.jornadas({})).jornadas;
      expect(j.gasCritico).toMatchObject({
        gas: 'CO',
        valor: 4,
        limite: null,
        tipoLimite: null,
        porcentaje: null,
      });
      expect(j.estado).toBe('incompleta');
    });
  });

  describe('CP-164 · trabajador y su origen', () => {
    it('el registro gana al export; registro en blanco o nulo cae al export', async () => {
      await lecturas(
        'REG',
        '2026-10-01 08:00',
        'H2S',
        1,
        13,
        {},
        { usuario: 'Usuario X' },
      );
      await registro('REG', '2026-10-01', '  Juan Pérez  ');
      await lecturas(
        'BLANCO',
        '2026-10-01 08:00',
        'H2S',
        1,
        13,
        {},
        { usuario: 'Usuario X' },
      );
      await registro('BLANCO', '2026-10-01', '   ');
      await lecturas(
        'NULO',
        '2026-10-01 08:00',
        'H2S',
        1,
        13,
        {},
        { usuario: 'Usuario X' },
      );
      await registro('NULO', '2026-10-01', null);
      await lecturas('NADIE', '2026-10-01 08:00', 'H2S', 1, 13);
      const r = await servicio.jornadas({});
      expect(
        r.jornadas.map((j) => [j.equipo, j.trabajador, j.trabajadorOrigen]),
      ).toEqual([
        ['BLANCO', 'Usuario X', 'export'],
        ['NADIE', null, null],
        ['NULO', 'Usuario X', 'export'],
        ['REG', 'Juan Pérez', 'registro'],
      ]);
    });

    it('el registro de otro día o de otro espacio no se usa', async () => {
      await lecturas(
        'A',
        '2026-10-02 08:00',
        'H2S',
        1,
        13,
        {},
        { usuario: 'Del export' },
      );
      await registro('A', '2026-10-01', 'De ayer');
      await registro('A', '2026-10-02', 'De otro espacio', otro);
      const [j] = (await servicio.jornadas({})).jornadas;
      expect([j.trabajador, j.trabajadorOrigen]).toEqual([
        'Del export',
        'export',
      ]);
    });
  });

  describe('CP-165 · CA-4: filtros de equipo y trabajador', () => {
    it('equipo exacto; trabajador sin mayúsculas ni espacios; opciones de todo el rango', async () => {
      await siembraQa();
      const porEquipo = await servicio.jornadas({ equipo: 'QA-0801' });
      expect(porEquipo.jornadas.map((j) => j.fecha)).toEqual([
        '2026-10-02',
        '2026-10-01',
      ]);
      expect(porEquipo.equipos).toEqual([
        'QA-0801',
        'QA-0802',
        'QA-0803',
        'QA-0804',
      ]);
      expect(porEquipo.trabajadores).toEqual([
        'Ana Torres',
        'Carlos Díaz',
        'Luis Rojas',
        'Marta Quispe',
      ]);

      const porTrabajador = await servicio.jornadas({
        trabajador: '  luis ROJAS ',
      });
      expect(porTrabajador.jornadas.map((j) => [j.fecha, j.equipo])).toEqual([
        ['2026-10-03', 'QA-0802'],
        ['2026-10-01', 'QA-0802'],
      ]);

      const ambos = await servicio.jornadas({
        equipo: 'QA-0801',
        trabajador: 'Marta Quispe',
      });
      expect(ambos.jornadas).toEqual([]);
      expect(ambos.equipos).toHaveLength(4);
    });

    it('el filtro de equipo distingue mayúsculas (se elige de la lista)', async () => {
      await siembraQa();
      expect((await servicio.jornadas({ equipo: 'qa-0801' })).jornadas).toEqual(
        [],
      );
    });

    it('las opciones se calculan sobre el rango pedido, no sobre todo el histórico', async () => {
      await siembraQa();
      const r = await servicio.jornadas({
        desde: '2026-10-03',
        hasta: '2026-10-03',
      });
      expect(r.equipos).toEqual(['QA-0802', 'QA-0804']);
      expect(r.trabajadores).toEqual(['Luis Rojas', 'Marta Quispe']);
    });
  });

  describe('CP-166 · CA-4: rango de fechas y errores', () => {
    it('sin fechas toma los 31 días que terminan en la última lectura', async () => {
      await lecturas('A', '2026-08-15 08:00', 'H2S', 1, 13);
      await lecturas('A', '2026-10-05 08:00', 'H2S', 1, 13);
      const r = await servicio.jornadas({});
      expect([r.desde, r.hasta]).toEqual(['2026-09-05', '2026-10-05']);
      expect(r.jornadas.map((j) => j.fecha)).toEqual(['2026-10-05']);
    });

    it('solo «hasta» cuenta 31 días hacia atrás; solo «desde» llega a la última lectura', async () => {
      await lecturas('A', '2026-09-01 08:00', 'H2S', 1, 13);
      await lecturas('A', '2026-10-05 08:00', 'H2S', 1, 13);
      const soloHasta = await servicio.jornadas({ hasta: '2026-10-01' });
      expect([soloHasta.desde, soloHasta.hasta]).toEqual([
        '2026-09-01',
        '2026-10-01',
      ]);
      expect(soloHasta.jornadas.map((j) => j.fecha)).toEqual(['2026-09-01']);
      const soloDesde = await servicio.jornadas({ desde: '2026-09-10' });
      expect([soloDesde.desde, soloDesde.hasta]).toEqual([
        '2026-09-10',
        '2026-10-05',
      ]);
    });

    it('31 días se aceptan; 32 dan 400 con el mensaje acordado', async () => {
      await lecturas('A', '2026-10-01 08:00', 'H2S', 1, 13);
      await expect(
        servicio.jornadas({ desde: '2026-09-01', hasta: '2026-10-01' }),
      ).resolves.toBeDefined();
      await expect(
        servicio.jornadas({ desde: '2026-08-31', hasta: '2026-10-01' }),
      ).rejects.toThrow(
        new BadRequestException('La lista de jornadas admite hasta 31 días.'),
      );
    });

    it.each([
      [
        { desde: '2026-02-30', hasta: '2026-03-01' },
        'Selecciona fechas válidas de inicio y fin (YYYY-MM-DD).',
      ],
      [
        { desde: '01/10/2026', hasta: '2026-10-02' },
        'Selecciona fechas válidas de inicio y fin (YYYY-MM-DD).',
      ],
      [
        { desde: '2026-10-02', hasta: '2026-10-01' },
        'La fecha de fin debe ser igual o posterior al inicio.',
      ],
    ])('%j → 400 «%s»', async (params, mensaje) => {
      await lecturas('A', '2026-10-01 08:00', 'H2S', 1, 13);
      await expect(servicio.jornadas(params)).rejects.toThrow(
        new BadRequestException(mensaje),
      );
    });

    it('solo «desde» posterior a la última lectura: 400 que habla de la fecha de fin', async () => {
      await lecturas('A', '2026-10-01 08:00', 'H2S', 1, 13);
      // Registra lo que pasa hoy (OBS): el usuario no eligió ninguna fecha de fin.
      await expect(servicio.jornadas({ desde: '2026-10-10' })).rejects.toThrow(
        'La fecha de fin debe ser igual o posterior al inicio.',
      );
    });

    it('un espacio sin lecturas devuelve la lista vacía y sin rango', async () => {
      expect(await servicio.jornadas({ equipo: 'X' })).toEqual({
        desde: null,
        hasta: null,
        jornadas: [],
        equipos: [],
        trabajadores: [],
      });
    });
  });

  describe('CP-167 · CA-1: alarma que cruza la medianoche', () => {
    it('cuenta en el día en que empezó; el día siguiente no la repite', async () => {
      // 22:00 → 02:00, sobre el punto de ajuste de 23:55 a 00:10.
      await lecturas('NOCHE', '2026-10-01 22:00', 'H2S', 1, 49, {
        23: 12,
        24: 12,
        25: 12,
        26: 12,
      });
      const r = await servicio.jornadas({});
      expect(r.jornadas.map((j) => [j.fecha, j.estado, j.alarmas])).toEqual([
        ['2026-10-02', 'incompleta', 0],
        ['2026-10-01', 'con_alarmas', 1],
      ]);
    });
  });

  // NF-13 · medición informativa, sin umbral. Solo con QA_HU08_VOLUMEN=<ruta del JSON>:
  // carga 160 detectores × 2 gases × 31 días × 144 lecturas (1 428 480 filas).
  const itVolumen = process.env.QA_HU08_VOLUMEN ? it : it.skip;
  describe('NF-13 · volumen de jornadas reales en 31 días', () => {
    itVolumen(
      'mide /jornadas con 1 día y con 31 días',
      async () => {
        await cx.unsafe(`
          INSERT INTO gas_lecturas (programa_id, equipo, gas, unidad, fecha_local, valor, usuario)
          SELECT '${programa}'::uuid, 'FLOTA-' || n, g, CASE g WHEN 'O2' THEN '%vol' ELSE 'ppm' END,
                 ('2026-10-01'::date + d) + time '06:00' + m * interval '5 minutes',
                 CASE WHEN g = 'O2' THEN 20.9 WHEN n % 10 = 0 AND m BETWEEN 10 AND 20 THEN 12 ELSE 1 END,
                 'Usuario ' || n
          FROM generate_series(1, 160) n, generate_series(0, 30) d, generate_series(0, 143) m, unnest(ARRAY['H2S','O2']) g
        `);
        await cx.unsafe('ANALYZE gas_lecturas');
        const medir = async (desde: string, hasta: string) => {
          const t0 = performance.now();
          const r = await servicio.jornadas({ desde, hasta });
          return {
            ms: Math.round(performance.now() - t0),
            jornadas: r.jornadas.length,
            conAlarmas: r.jornadas.filter((j) => j.estado === 'con_alarmas')
              .length,
            bytes: JSON.stringify(r).length,
          };
        };
        const dia = await medir('2026-10-01', '2026-10-01');
        const mes = await medir('2026-10-01', '2026-10-31');
        expect(dia.jornadas).toBe(160);
        expect(mes.jornadas).toBe(160 * 31);
        expect(mes.conAlarmas).toBe(16 * 31);
        const destino = process.env.QA_HU08_VOLUMEN!;
        mkdirSync(dirname(destino), { recursive: true });
        writeFileSync(
          destino,
          JSON.stringify(
            {
              fecha: new Date().toISOString(),
              lecturas: 160 * 2 * 31 * 144,
              dia,
              mes,
            },
            null,
            2,
          ),
        );
      },
      600_000,
    );
  });

  describe('CP-168 · aislamiento por espacio y lecturas de prueba', () => {
    it('no mezcla jornadas, alarmas ni trabajadores de otro espacio o de prueba', async () => {
      await lecturas(
        'MIO',
        '2026-10-01 08:00',
        'H2S',
        1,
        13,
        {},
        { usuario: 'Mío' },
      );
      await lecturas(
        'MIO',
        '2026-10-01 08:00',
        'H2S',
        16,
        13,
        {},
        { p: otro, usuario: 'Ajeno' },
      );
      await lecturas(
        'AJENO',
        '2026-10-02 08:00',
        'H2S',
        16,
        13,
        {},
        { p: otro, usuario: 'Ajeno' },
      );
      await lecturas(
        'MIO',
        '2026-10-03 08:00',
        'H2S',
        16,
        13,
        {},
        { prueba: true, usuario: 'Prueba' },
      );
      const r = await servicio.jornadas({});
      expect(
        r.jornadas.map((j) => [j.equipo, j.fecha, j.estado, j.trabajador]),
      ).toEqual([['MIO', '2026-10-01', 'incompleta', 'Mío']]);
      expect([r.equipos, r.trabajadores, r.hasta]).toEqual([
        ['MIO'],
        ['Mío'],
        '2026-10-01',
      ]);
    });
  });
});
