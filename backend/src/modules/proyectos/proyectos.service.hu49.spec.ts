import { Test, TestingModule } from '@nestjs/testing';
import { ProyectosService } from './proyectos.service';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { DB } from '../../db/tokens';
import { CronogramaService } from '../cronograma/cronograma.service';

const cronogramaMock = {
  detectarConflictosCronograma: jest.fn().mockResolvedValue({
    personales: [],
    equipos: [],
    ausencias: [],
    tieneConflictos: false,
  }),
};

describe('HU-49: Cambio manual de estado y motivo obligatorio', () => {
  let service: ProyectosService;
  let dbMock: any;

  beforeEach(async () => {
    dbMock = {
      select: jest.fn().mockReturnThis(),
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      limit: jest.fn(),
      innerJoin: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      values: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      transaction: jest.fn().mockImplementation(async (cb) => cb(dbMock)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProyectosService,
        { provide: DB, useValue: dbMock },
        { provide: CronogramaService, useValue: cronogramaMock },
      ],
    }).compile();

    service = module.get<ProyectosService>(ProyectosService);
  });

  const baseProyecto = (estado: string) => ({
    id: 'proj-1',
    nombre: 'Proy A',
    fechaInicio: '2026-06-01',
    fechaFin: '2026-06-30',
    estado,
    puntajeLider: null,
    encargadoPersonalId: 'enc-1',
  });

  it('cambia activo → reprogramado cuando motivo >= 5 chars', async () => {
    dbMock.limit
      .mockResolvedValueOnce([baseProyecto('activo')])     // obtener proyecto
      .mockResolvedValueOnce([{ id: 'p', nombres: 'L', apellidos: 'X' }]); // _resolverUsuarioId

    const result = await service.cambiarEstadoProyecto(
      'proj-1',
      { estado: 'reprogramado', motivo: 'Bloqueo de vías' } as any,
      'user-1',
    );

    expect(result).toBeDefined();
    expect(dbMock.insert).toHaveBeenCalled();
    expect(dbMock.update).toHaveBeenCalled();
  });

  it('rechaza transición en_planificacion → completado (no permitida)', async () => {
    dbMock.limit.mockResolvedValueOnce([baseProyecto('en_planificacion')]);

    await expect(
      service.cambiarEstadoProyecto(
        'proj-1',
        { estado: 'completado', motivo: 'Algo' } as any,
        'user-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rechaza si motivo < 5 chars', async () => {
    dbMock.limit.mockResolvedValueOnce([baseProyecto('activo')]);

    await expect(
      service.cambiarEstadoProyecto(
        'proj-1',
        { estado: 'reprogramado', motivo: 'hola' } as any,
        'user-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rechaza cerrar (completado → activo) si ya tiene puntaje de líder', async () => {
    dbMock.limit.mockResolvedValueOnce([
      { ...baseProyecto('completado'), puntajeLider: 4 },
    ]);

    await expect(
      service.cambiarEstadoProyecto(
        'proj-1',
        { estado: 'activo', motivo: 'Necesito reactivar' } as any,
        'user-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('permite cerrar definitivamente: completado → cerrado', async () => {
    dbMock.limit
      .mockResolvedValueOnce([baseProyecto('completado')])     // obtener proyecto
      .mockResolvedValueOnce([{ id: 'u', nombres: 'X', apellidos: 'Y' }]); // usuario

    const result = await service.cambiarEstadoProyecto(
      'proj-1',
      { estado: 'cerrado', motivo: 'Proyecto facturado y cerrado' } as any,
      'user-1',
    );

    expect(result).toBeDefined();
  });

  it('lanza NotFound si el proyecto no existe', async () => {
    dbMock.limit.mockResolvedValueOnce([]);

    await expect(
      service.cambiarEstadoProyecto(
        'proj-inexistente',
        { estado: 'activo', motivo: 'cualquier cosa' } as any,
        'user-1',
      ),
    ).rejects.toThrow(NotFoundException);
  });
});

describe('HU-49: getHistorial paginado', () => {
  let service: ProyectosService;
  let dbMock: any;

  beforeEach(async () => {
    dbMock = {
      select: jest.fn().mockReturnThis(),
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      limit: jest.fn(),
      offset: jest.fn(),
      orderBy: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      inArray: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProyectosService,
        { provide: DB, useValue: dbMock },
        { provide: CronogramaService, useValue: cronogramaMock },
      ],
    }).compile();
    service = module.get<ProyectosService>(ProyectosService);
  });

  it('devuelve items paginados del historial', async () => {
    dbMock.limit
      .mockResolvedValueOnce([{ id: 'proj-1' }])  // proyecto existe
      .mockReturnValueOnce({
        then: (cb: any) => cb([{
          id: 'h1',
          tipoCambio: 'cambio_estado',
          campoModificado: 'estado',
          valorAnterior: 'activo',
          valorNuevo: 'reprogramado',
          motivo: 'Bloqueo',
          estadoAnterior: 'activo',
          estadoNuevo: 'reprogramado',
          fechaInicioAnterior: null,
          fechaFinAnterior: null,
          snapshotOriginal: null,
          registradoPor: 'u1',
          createdAt: '2026-06-15T10:00:00Z',
        }]),
      });
    dbMock.offset.mockReturnValueOnce({
      then: (cb: any) => cb([]),
    });
    // count query
    dbMock.select.mockReturnValueOnce(dbMock.select);
    dbMock.from.mockReturnValueOnce(dbMock.from);
    dbMock.where.mockReturnValueOnce(dbMock.where);
    dbMock.limit.mockResolvedValueOnce([{ count: 1 }]);

    const result = await service.getHistorial('proj-1', { page: 1, limit: 20 });
    expect(result.items).toHaveLength(1);
    expect(result.total).toBe(1);
    expect(result.page).toBe(1);
  });
});
