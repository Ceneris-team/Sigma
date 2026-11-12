import { Test, TestingModule } from '@nestjs/testing';
import { EquiposService } from './equipos.service';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { DB } from '../../db/tokens';
import { CalibracionAlertService } from './services/calibracion-alert.service';
import { EstadoDevolucion, RegistrarDevolucionDto } from './dto/registrar-devolucion.dto';

describe('HU-04: Registrar devolución de equipo', () => {
  let service: EquiposService;
  let dbMock: any;

  beforeEach(async () => {
    dbMock = {
      select: jest.fn().mockReturnThis(),
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      limit: jest.fn(),
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      values: jest.fn().mockReturnThis(),
      returning: jest.fn(),
      innerJoin: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EquiposService,
        { provide: CalibracionAlertService, useValue: {} },
        {
          provide: DB,
          useValue: dbMock,
        },
      ],
    }).compile();

    service = module.get<EquiposService>(EquiposService);
  });

  it('observación requerida cuando estado = devuelto_con_observaciones', async () => {
    await expect(
      service.registrarDevolucion('asig-1', {
        estadoDevolucion: EstadoDevolucion.DEVUELTO_CON_OBSERVACIONES,
        observacionDevolucion: '',
      }, 'user-1'),
    ).rejects.toThrow(BadRequestException);
  });

  it('observación prohibida cuando estado = devuelto_operativo', async () => {
    dbMock.limit
      .mockResolvedValueOnce([{ id: 'asig-1', fechaDevolucion: null }])   // asignación
      .mockResolvedValueOnce([{ id: 'asig-1' }]);                         // returning update

    const result = await service.registrarDevolucion('asig-1', {
      estadoDevolucion: EstadoDevolucion.DEVUELTO_OPERATIVO,
    } as RegistrarDevolucionDto, 'user-1');

    expect(result.message).toBe('Devolución registrada correctamente.');
  });

  it('error si asignación ya fue devuelta', async () => {
    dbMock.limit.mockResolvedValue([{ id: 'asig-1', fechaDevolucion: '2026-05-01' }]);

    await expect(
      service.registrarDevolucion('asig-1', {
        estadoDevolucion: EstadoDevolucion.DEVUELTO_OPERATIVO,
      } as RegistrarDevolucionDto, 'user-1'),
    ).rejects.toThrow(ConflictException);
  });

  it('getUltimoUso devuelve mensaje cuando no hay historial', async () => {
    dbMock.limit
      .mockResolvedValueOnce([{ id: 'equipo-1' }])   // _assertEquipoExiste
      .mockResolvedValueOnce([]);                    // último uso

    const result = await service.getUltimoUso('equipo-1');

    expect(result).toEqual({ mensaje: 'Sin uso previo registrado' });
  });
});
