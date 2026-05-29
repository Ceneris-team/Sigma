// src/modules/equipos/services/calibracion-alert.service.spec.ts

import { Test, TestingModule } from '@nestjs/testing';
import { CalibracionAlertService } from './calibracion-alert.service';
import { EmailService } from '../../emos-sync/services/email.service';
import { ConfigService } from '@nestjs/config';
import { DB } from '../../../db/tokens';

// ── Mocks base ────────────────────────────────────────────────────────────────

const dbMock = {
  select: jest.fn(),
  insert: jest.fn(),
  update: jest.fn(),
};

const emailMock = {
  enviarAlertaCalibracion: jest.fn().mockResolvedValue(undefined),
};

const configMock = {
  get: (key: string) => ({ ALERT_EMAIL_TO: 'liliana@sigma.pe', SMTP_USER: 'sigma@sigma.pe' }[key]),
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

// verificarYEnviarAlertas — candidatos (from → innerJoin → innerJoin → where)
const mkCandidatos = (result: unknown[]) => ({
  from: jest.fn().mockReturnValue({
    innerJoin: jest.fn().mockReturnValue({
      innerJoin: jest.fn().mockReturnValue({
        where: jest.fn().mockResolvedValue(result),
      }),
    }),
  }),
});

// _procesarAlerta — check duplicado (from → where → limit)
const mkDuplicado = (result: unknown[]) => ({
  from: jest.fn().mockReturnValue({
    where: jest.fn().mockReturnValue({
      limit: jest.fn().mockResolvedValue(result),
    }),
  }),
});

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
    emailMock.enviarAlertaCalibracion.mockResolvedValue(undefined);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CalibracionAlertService,
        { provide: DB, useValue: dbMock },
        { provide: EmailService, useValue: emailMock },
        { provide: ConfigService, useValue: configMock },
      ],
    }).compile();

    service = module.get<CalibracionAlertService>(CalibracionAlertService);
  });

  // ── Test 1 ────────────────────────────────────────────────────────────────
  it('no envía email si ya existe alerta no leída del mismo tipo', async () => {
    // Orden real: candidatosPorVencer → duplicate check (en el loop) → vencidos
    dbMock.select
      .mockReturnValueOnce(mkCandidatos([candidatoBase])) // candidatosPorVencer: 1 resultado
      .mockReturnValueOnce(mkDuplicado([{ id: 'ya-existe' }])) // duplicate check: ya existe
      .mockReturnValueOnce(mkCandidatos([])); // vencidos: vacío

    await service.verificarYEnviarAlertas();

    expect(emailMock.enviarAlertaCalibracion).not.toHaveBeenCalled();
    expect(dbMock.insert).not.toHaveBeenCalled();
  });

  // ── Test 2 ────────────────────────────────────────────────────────────────
  it('inserta alerta y envía email si no existe alerta previa', async () => {
    // Orden real: candidatosPorVencer → duplicate check (en el loop) → vencidos
    dbMock.select
      .mockReturnValueOnce(mkCandidatos([candidatoBase])) // candidatosPorVencer: 1 resultado
      .mockReturnValueOnce(mkDuplicado([])) // duplicate check: sin duplicado
      .mockReturnValueOnce(mkCandidatos([])); // vencidos: vacío

    dbMock.insert.mockReturnValue(mkInsert());

    await service.verificarYEnviarAlertas();

    expect(dbMock.insert).toHaveBeenCalledTimes(1);
    expect(emailMock.enviarAlertaCalibracion).toHaveBeenCalledTimes(1);

    const params = emailMock.enviarAlertaCalibracion.mock.calls[0][0];
    expect(params.numeroSerie).toBe('DOS-2023-001');
    expect(params.tipoAlerta).toBe('por_vencer');
    expect(params.dias).toBeGreaterThan(0);
  });

  // ── Test 3 ────────────────────────────────────────────────────────────────
  it('procesa equipo vencido con tipoAlerta vencida y días negativo', async () => {
    const candidatoVencido = { ...candidatoBase, fechaVencimiento: FECHA_VENCIDA };

    dbMock.select
      .mockReturnValueOnce(mkCandidatos([])) // candidatosPorVencer: vacío
      .mockReturnValueOnce(mkCandidatos([candidatoVencido])) // vencidos: 1 resultado
      .mockReturnValueOnce(mkDuplicado([])); // duplicate check: sin duplicado

    dbMock.insert.mockReturnValue(mkInsert());

    await service.verificarYEnviarAlertas();

    expect(emailMock.enviarAlertaCalibracion).toHaveBeenCalledTimes(1);

    const params = emailMock.enviarAlertaCalibracion.mock.calls[0][0];
    expect(params.tipoAlerta).toBe('vencida');
    expect(params.dias).toBeLessThan(0);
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
