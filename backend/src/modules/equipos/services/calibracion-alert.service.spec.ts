// src/modules/equipos/services/calibracion-alert.service.spec.ts

import { Test, TestingModule } from '@nestjs/testing';
import { CalibracionAlertService } from './calibracion-alert.service';
import { DB } from '../../../db/tokens';

// ── Mocks base ────────────────────────────────────────────────────────────────

const dbMock = {
  select: jest.fn(),
  insert: jest.fn(),
  update: jest.fn(),
  execute: jest.fn(),
};

// ── Fixtures ──────────────────────────────────────────────────────────────────

const EQUIPO_ID = 'aaaaaaaa-0001-0001-0001-000000000001';

const HOY = new Date();
HOY.setHours(0, 0, 0, 0);

const en20Dias = new Date(HOY);
en20Dias.setDate(HOY.getDate() + 20);
const FECHA_20_DIAS = en20Dias.toISOString().split('T')[0];

const hace5Dias = new Date(HOY);
hace5Dias.setDate(HOY.getDate() - 5);
const FECHA_VENCIDA = hace5Dias.toISOString().split('T')[0];

const candidatoBase = {
  equipoId: EQUIPO_ID,
  certId: 'cert-001',
  numeroSerie: 'DOS-2023-001',
  nombreModelo: 'SV 104BL',
  tipoNombre: 'Dosímetro de ruido',
  fechaVencimiento: FECHA_20_DIAS,
};

// ── Helpers de mock ───────────────────────────────────────────────────────────
//
// Cada helper construye la cadena EXACTA que ese método del service ejecuta.
// Drizzle encadena: select → from → [innerJoin*] → [leftJoin*] → where → [limit|orderBy]
// Si un eslabón devuelve undefined, el siguiente explota.

// equipos alertables en sincronizar (from → where)
const mkEquiposAlertables = (result: unknown[]) => ({
  from: jest.fn().mockReturnValue({
    where: jest.fn().mockResolvedValue(result),
  }),
});

// listarAlertasActivas (from → innerJoin → innerJoin → leftJoin → where → orderBy)
const mkListar = (result: unknown[]) => ({
  from: jest.fn().mockReturnValue({
    innerJoin: jest.fn().mockReturnValue({
      innerJoin: jest.fn().mockReturnValue({
        leftJoin: jest.fn().mockReturnValue({
          where: jest.fn().mockReturnValue({
            orderBy: jest.fn().mockResolvedValue(result),
          }),
        }),
      }),
    }),
  }),
});

const mkInsert  = () => ({ values: jest.fn().mockResolvedValue([]) });
const mkUpdate  = () => ({ set: jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue([]) }) });

// ── Suite ─────────────────────────────────────────────────────────────────────

describe('CalibracionAlertService (HU-05)', () => {
  let service: CalibracionAlertService;

  beforeEach(async () => {
    jest.resetAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CalibracionAlertService,
        { provide: DB, useValue: dbMock },
      ],
    }).compile();

    service = module.get<CalibracionAlertService>(CalibracionAlertService);
  });

  it('listarAlertasActivas recalcula el estado por fecha antes de sincronizar las alertas', async () => {
    dbMock.update.mockReturnValue(mkUpdate());
    dbMock.select
      .mockReturnValueOnce(mkEquiposAlertables([]))
      .mockReturnValueOnce(mkEquiposAlertables([]))
      .mockReturnValueOnce(mkListar([]));

    await service.listarAlertasActivas();

    expect(dbMock.execute).toHaveBeenCalledTimes(1);
    expect(dbMock.execute.mock.invocationCallOrder[0]).toBeLessThan(dbMock.update.mock.invocationCallOrder[0]);
  });

  // ── Test 4 ────────────────────────────────────────────────────────────────
  it('alertasCesanConNuevoCertificado marca leida=true para el equipo', async () => {
    dbMock.update.mockReturnValue(mkUpdate());

    await service.alertasCesanConNuevoCertificado(EQUIPO_ID);

    expect(dbMock.update).toHaveBeenCalledTimes(1);
  });

  // ── Test 5 ────────────────────────────────────────────────────────────────
  it('listarAlertasActivas devuelve alertas con leida=false', async () => {
    const alertaFila = {
      id: 'alerta-001',
      tipoAlerta: 'por_vencer',
      enviadaEn: new Date().toISOString(),
      leida: false,
      leidaEn: null,
      equipoId: EQUIPO_ID,
      numeroSerie: 'DOS-2023-001',
      nombreModelo: 'SV 104BL',
      estadoCalibracion: 'por_vencer',
      tipoEquipo: 'Dosímetro de ruido',
      fechaVencimiento: FECHA_20_DIAS,
    };

    dbMock.update.mockReturnValue(mkUpdate());
    dbMock.select
      .mockReturnValueOnce(mkEquiposAlertables([])) // subquery equipos sin alerta
      .mockReturnValueOnce(mkEquiposAlertables([])) // equipos por_vencer / vencida
      .mockReturnValueOnce(mkListar([alertaFila]));

    const result = await service.listarAlertasActivas();

    expect(result).toHaveLength(1);
    expect(result[0]).toHaveProperty('numeroSerie', 'DOS-2023-001');
    expect(result[0]).toHaveProperty('leida', false);
  });

  // ── Test 6 ────────────────────────────────────────────────────────────────
  it('marcarLeida hace UPDATE con leida=true para el alertaId dado', async () => {
    dbMock.update.mockReturnValue(mkUpdate());

    await service.marcarLeida('alerta-001');

    expect(dbMock.update).toHaveBeenCalledTimes(1);
  });
});
