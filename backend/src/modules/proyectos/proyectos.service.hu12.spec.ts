import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { ProyectosService } from './proyectos.service';
import { DB } from '../../db/tokens';
import { CronogramaService } from '../cronograma/cronograma.service';

/**
 * Mock de Drizzle: cada método de la cadena devuelve el mismo objeto, y el
 * resultado se consume de una cola en el orden en que el servicio ejecuta las
 * consultas (ya sea con `await` directo sobre la cadena o cerrando con
 * `.limit()` / `.orderBy()`).
 */
function crearDbMock(resultados: unknown[][]) {
  let i = 0;
  const siguiente = () => Promise.resolve(resultados[i++] ?? []);

  // Cada consulta arranca con su propia cadena; solo las cadenas son
  // "thenable" para que el objeto db se pueda inyectar sin que Nest lo espere.
  const nuevaCadena = () => {
    const chain: Record<string, unknown> = {};
    for (const m of [
      'from',
      'where',
      'innerJoin',
      'leftJoin',
      'values',
      'set',
      'returning',
      'offset',
    ]) {
      chain[m] = jest.fn(() => chain);
    }
    chain.limit = jest.fn(() => siguiente());
    chain.orderBy = jest.fn(() => siguiente());
    chain.then = (res: unknown, rej: unknown) =>
      siguiente().then(res as never, rej as never);
    return chain;
  };

  const db = {
    select: jest.fn(nuevaCadena),
    insert: jest.fn(nuevaCadena),
    update: jest.fn(nuevaCadena),
    transaction: jest.fn(async (cb: (tx: unknown) => unknown) => cb(db)),
  };

  return db as never;
}

const cronogramaMock = {
  detectarConflictosCronograma: jest.fn(),
};

const PROYECTO_BASE = {
  id: 'proj-1',
  nombre: 'Monitoreo Q3',
  clienteId: 'cli-1',
  sedeMineraId: 'sede-1',
  tipoServicio: 'Monitoreo ambiental',
  fechaInicio: '2026-09-01',
  fechaFin: '2026-09-30',
  estado: 'activo',
};

async function crearServicio(resultados: unknown[][]) {
  const module: TestingModule = await Test.createTestingModule({
    providers: [
      ProyectosService,
      { provide: DB, useValue: crearDbMock(resultados) },
      { provide: CronogramaService, useValue: cronogramaMock },
    ],
  }).compile();
  return module.get<ProyectosService>(ProyectosService);
}

describe('HU-12: Editar información básica del proyecto', () => {
  beforeEach(() => {
    cronogramaMock.detectarConflictosCronograma.mockReset();
    cronogramaMock.detectarConflictosCronograma.mockResolvedValue({
      personales: [],
      equipos: [],
      ausencias: [],
      tieneConflictos: false,
    });
  });

  it('bloquea el guardado si la fecha de inicio es mayor que la de fin', async () => {
    const service = await crearServicio([[PROYECTO_BASE]]);

    await expect(
      service.actualizarBasico(
        'proj-1',
        { fechaInicio: '2026-10-15', fechaFin: '2026-10-01' },
        null,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it.each(['completado', 'cerrado'])(
    'no permite editar un proyecto en estado %s',
    async (estado) => {
      const service = await crearServicio([[{ ...PROYECTO_BASE, estado }]]);

      await expect(
        service.actualizarBasico('proj-1', { nombre: 'Otro nombre' }, null),
      ).rejects.toThrow(BadRequestException);
    },
  );

  it('avisa (409) cuando hay días registrados fuera del nuevo rango', async () => {
    const service = await crearServicio([
      [PROYECTO_BASE], // _resolverEdicionBasica: proyecto
      [{ id: 'pp-1' }], // personal asignado
      [], // equipos asignados
      [
        { fecha: '2026-09-28', tipoDia: 'campo' },
        { fecha: '2026-09-29', tipoDia: 'traslado' },
      ], // días fuera de rango
      [], // bloques del cronograma
    ]);

    await expect(
      service.actualizarBasico(
        'proj-1',
        { fechaInicio: '2026-09-01', fechaFin: '2026-09-20' },
        null,
      ),
    ).rejects.toMatchObject({
      response: {
        advertencias: {
          diasFueraDeRango: {
            total: 2,
            porTipo: [
              { tipoDia: 'campo', cantidad: 1, fechas: ['2026-09-28'] },
              { tipoDia: 'traslado', cantidad: 1, fechas: ['2026-09-29'] },
            ],
          },
          tieneAdvertencias: true,
        },
      },
    });
  });

  it('avisa (409) cuando los recursos asignados quedarían en conflicto', async () => {
    cronogramaMock.detectarConflictosCronograma.mockResolvedValue({
      personales: [
        {
          personalId: 'p-1',
          nombres: 'Ana',
          apellidos: 'Torres',
          dni: '12345678',
          proyectoId: 'proj-2',
          proyectoNombre: 'Otro proyecto',
        },
      ],
      equipos: [],
      ausencias: [],
      tieneConflictos: true,
    });

    const service = await crearServicio([
      [PROYECTO_BASE],
      [{ id: 'pp-1' }], // 1 personal asignado
      [], // sin equipos
      [], // sin días fuera de rango
      [], // sin bloques
    ]);

    const error = await service
      .actualizarBasico(
        'proj-1',
        { fechaInicio: '2026-10-01', fechaFin: '2026-10-31' },
        null,
      )
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ConflictException);
    expect(cronogramaMock.detectarConflictosCronograma).toHaveBeenCalledWith(
      'proj-1',
      '2026-10-01',
      '2026-10-31',
    );
  });

  it('no consulta advertencias si las fechas no cambian', async () => {
    const service = await crearServicio([
      [PROYECTO_BASE],
      [], // obtenerPorId (no relevante para esta aserción)
    ]);

    await service
      .actualizarBasico('proj-1', { nombre: 'Monitoreo Q3 (rev. 2)' }, null)
      .catch(() => undefined);

    expect(cronogramaMock.detectarConflictosCronograma).not.toHaveBeenCalled();
  });

  it('previewEdicionBasica devuelve los campos que cambiarían sin guardar', async () => {
    const service = await crearServicio([
      [PROYECTO_BASE],
      [], // personal asignado
      [], // equipos asignados
      [], // días fuera de rango
      [], // bloques
    ]);

    const resultado = await service.previewEdicionBasica('proj-1', {
      fechaFin: '2026-10-15',
      tipoServicio: 'Monitoreo ocupacional',
    });

    expect(resultado.cambios).toEqual([
      { campo: 'fechaFin', anterior: '2026-09-30', nuevo: '2026-10-15' },
      {
        campo: 'tipoServicio',
        anterior: 'Monitoreo ambiental',
        nuevo: 'Monitoreo ocupacional',
      },
    ]);
    expect(resultado.advertencias.tieneAdvertencias).toBe(false);
  });
});
