import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import {
  sqlAgrupacionJornadas,
  validarAgrupacion,
  type ConsultaAgrupacionJornadas,
} from './jornadas/agrupacion-jornadas';
import { JornadasGasesService } from './jornadas/jornadas.service';

const programa = '00000000-0000-4000-8000-000000000001';
const base: ConsultaAgrupacionJornadas = {
  desde: '2026-01-01',
  hasta: '2026-01-02',
};
const turno: ConsultaAgrupacionJornadas = {
  ...base,
  agrupacion: 'turno',
  inicioTurno: '06:00',
  horasTurno: 12,
};

describe('HT-06: reglas y consulta de jornadas', () => {
  it('usa día calendario cuando no se elige turno', () => {
    expect(validarAgrupacion(base).agrupacion).toBe('dia');
  });
  it.each([
    { desde: '2026-02-30' },
    { desde: '0000-01-01' },
    { desde: undefined },
    { desde: '2026-01-03' },
    { hasta: '2026-04-04' },
    { agrupacion: 'semana' },
    { equipo: ['otro'] },
    { gas: 'x'.repeat(61) },
  ])('rechaza parámetros inválidos: %j', (cambio) => {
    expect(() =>
      validarAgrupacion({ ...base, ...cambio } as ConsultaAgrupacionJornadas),
    ).toThrow();
  });
  it('admite un trimestre de 93 fechas y un único día', () => {
    expect(() =>
      validarAgrupacion({ ...base, hasta: '2026-04-03' }),
    ).not.toThrow();
    expect(() =>
      validarAgrupacion({ ...base, hasta: base.desde }),
    ).not.toThrow();
  });
  it.each([
    { inicioTurno: undefined },
    { inicioTurno: '24:00' },
    { inicioTurno: '06:60' },
    { inicioTurno: '6:00' },
    { horasTurno: 0 },
    { horasTurno: 24 },
  ])('exige inicio válido y duración de 8 o 12 horas: %j', (cambio) => {
    expect(() => validarAgrupacion({ ...turno, ...cambio })).toThrow();
  });
  it.each([8, 12])('admite turnos de %i horas', (horasTurno) => {
    expect(() => validarAgrupacion({ ...turno, horasTurno })).not.toThrow();
  });
  it('exige resolver el espacio antes de consultar registros', async () => {
    const execute = jest.fn();
    const servicio = new JornadasGasesService({ execute } as never);
    await expect(
      servicio.agrupadas(() => Promise.reject(new Error('Sin espacio')), base),
    ).rejects.toThrow('Sin espacio');
    expect(execute).not.toHaveBeenCalled();
  });
});

// La misma consulta de producción sobre datos aislados; sin escrituras ni migraciones.
const conBase = process.env.DATABASE_URL ? it : it.skip;
describe('HT-06: agrupación SQL real de varios días y medianoche', () => {
  let cx: ReturnType<typeof postgres>;
  beforeAll(() => {
    if (process.env.DATABASE_URL)
      cx = postgres(process.env.DATABASE_URL, { max: 1 });
  });
  afterAll(async () => {
    if (cx) await cx.end();
  });
  const fuente = sql`
    SELECT * FROM (VALUES
      (${programa}::uuid, 'A', 'CO', timestamp '2026-01-01 05:59:59', false),
      (${programa}::uuid, 'A', 'CO', timestamp '2026-01-01 06:00:00', false),
      (${programa}::uuid, 'A', 'CO', timestamp '2026-01-01 17:59:59', false),
      (${programa}::uuid, 'A', 'CO', timestamp '2026-01-01 18:00:00', false),
      (${programa}::uuid, 'A', 'CO', timestamp '2026-01-01 23:59:59', false),
      (${programa}::uuid, 'A', 'CO', timestamp '2026-01-02 00:00:00', false),
      (${programa}::uuid, 'A', 'CO', timestamp '2026-01-02 05:59:59', false),
      (${programa}::uuid, 'A', 'CO', timestamp '2026-01-02 06:00:00', false),
      (${programa}::uuid, 'A', 'CO', timestamp '2026-01-01 08:00:00', true),
      ('00000000-0000-4000-8000-000000000002'::uuid, 'A', 'CO', timestamp '2026-01-01 08:00:00', false),
      (${programa}::uuid, 'B', 'H2S', timestamp '2026-01-01 08:00:00', false)
    ) AS datos(programa_id, equipo, gas, fecha_local, es_prueba)
  `;
  const consultar = (p: ConsultaAgrupacionJornadas) =>
    drizzle(cx).execute(sqlAgrupacionJornadas(programa, p, fuente));
  conBase(
    'separa días a medianoche y mantiene aislados equipos, espacios y pruebas',
    async () => {
      const filas = await consultar(base);
      expect(filas.map((f) => [f.equipo, f.inicio, f.lecturas])).toEqual([
        ['A', '2026-01-01T00:00:00', 5],
        ['B', '2026-01-01T00:00:00', 1],
        ['A', '2026-01-02T00:00:00', 3],
      ]);
    },
  );
  conBase(
    'un turno nocturno conserva cuatro lecturas antes y después de medianoche',
    async () => {
      const filas = await consultar({ ...turno, equipo: 'A', gas: 'CO' });
      expect(filas.map((f) => [f.inicio, f.fin, f.lecturas])).toEqual([
        ['2026-01-01T06:00:00', '2026-01-01T18:00:00', 2],
        ['2026-01-01T18:00:00', '2026-01-02T06:00:00', 4],
        ['2026-01-02T06:00:00', '2026-01-02T18:00:00', 1],
      ]);
      expect(filas[1].primeraLectura).toBe('2026-01-01T18:00:00');
      expect(filas[1].ultimaLectura).toBe('2026-01-02T05:59:59');
    },
  );
  conBase(
    'incluye el final nocturno del último día y excluye el turno anterior al rango',
    async () => {
      const filas = await consultar({
        ...turno,
        hasta: base.desde,
        equipo: 'A',
      });
      expect(filas.map((f) => f.lecturas)).toEqual([2, 4]);
    },
  );
  conBase(
    'cambia a tres turnos de 8 horas sin duplicar los límites',
    async () => {
      const filas = await consultar({ ...turno, horasTurno: 8, equipo: 'A' });
      expect(filas.map((f) => [f.inicio, f.lecturas])).toEqual([
        ['2026-01-01T06:00:00', 1],
        ['2026-01-01T14:00:00', 2],
        ['2026-01-01T22:00:00', 3],
        ['2026-01-02T06:00:00', 1],
      ]);
    },
  );
  conBase(
    'aplica el filtro de gas y devuelve vacío sin coincidencias',
    async () => {
      expect(
        (await consultar({ ...base, gas: 'H2S' })).map((f) => f.equipo),
      ).toEqual(['B']);
      expect(await consultar({ ...base, equipo: 'inexistente' })).toEqual([]);
    },
  );
  conBase(
    'un mes conserva las jornadas separadas sin fabricar días vacíos',
    async () => {
      const filas = await consultar({
        ...base,
        hasta: '2026-01-31',
        equipo: 'A',
      });
      expect(filas.map((f) => f.lecturas)).toEqual([5, 3]);
    },
  );
  conBase('respeta una hora de inicio con minutos', async () => {
    const filas = await consultar({
      ...turno,
      inicioTurno: '06:30',
      equipo: 'A',
    });
    expect(filas.map((f) => [f.inicio, f.lecturas])).toEqual([
      ['2026-01-01T06:30:00', 2],
      ['2026-01-01T18:30:00', 4],
    ]);
  });
});
