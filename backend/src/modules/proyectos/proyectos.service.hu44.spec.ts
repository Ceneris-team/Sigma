import { Test, TestingModule } from '@nestjs/testing';
import { ProyectosService } from './proyectos.service';
import { BadRequestException, ConflictException } from '@nestjs/common';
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

describe('HU-44: Validación de ausencias al asignar personal', () => {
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

  it('asignar con vacaciones APROBADAS en rango del proyecto → 422', async () => {
    dbMock.limit
      .mockResolvedValueOnce([{ id: 'p1', nombre: 'Proy A', fechaInicio: '2026-06-01', fechaFin: '2026-06-30', estado: 'activo' }]) // proyecto
      .mockResolvedValueOnce([{ id: 'per1', nombres: 'Juan', apellidos: 'Perez', disponibilidad: 'disponible', activo: true }]) // trabajador
      .mockResolvedValueOnce([{ fechaVencimiento: '2026-12-01', estadoAptitud: 'apto', vigente: true }]) // EMO
      .mockResolvedValueOnce([]) // conflicto proyecto
      .mockResolvedValueOnce([{ tipo: 'vacaciones', motivo: null, estado: 'aprobada' }]) // ausencia bloqueo
      .mockResolvedValueOnce([]); // ya asignado

    await expect(
      service.asignarPersonal('proj-1', { personalIds: ['per1'] } as any, 'user-1'),
    ).rejects.toThrow(BadRequestException);
  });

  it('asignar con vacaciones PENDIENTES en rango del proyecto → 200 con advertencia', async () => {
    dbMock.limit
      .mockResolvedValueOnce([{ id: 'p1', nombre: 'Proy A', fechaInicio: '2026-06-01', fechaFin: '2026-06-30', estado: 'activo' }])
      .mockResolvedValueOnce([{ id: 'per1', nombres: 'Juan', apellidos: 'Perez', disponibilidad: 'disponible', activo: true }])
      .mockResolvedValueOnce([{ fechaVencimiento: '2026-12-01', estadoAptitud: 'apto', vigente: true }])
      .mockResolvedValueOnce([]) // conflicto proyecto
      .mockResolvedValueOnce([]) // ausencia bloqueo
      .mockResolvedValueOnce([{ tipo: 'vacaciones', estado: 'pendiente' }]) // ausencia pendiente
      .mockResolvedValueOnce([]) // ya asignado
      .mockResolvedValueOnce([]); // insert

    const result = await service.asignarPersonal('proj-1', { personalIds: ['per1'] } as any, 'user-1');

    expect(result.asignados).toBe(1);
    expect(result.advertencias.length).toBeGreaterThan(0);
    expect(result.advertencias[0]).toContain('pendiente');
  });
});
