import * as dotenv from 'dotenv';
import * as path from 'path';
dotenv.config({ path: path.join(__dirname, '../../../.env') });

import { Test, TestingModule } from '@nestjs/testing';
import { EmosAlertService } from './services/emos-alert.service';
import { EmailService } from './services/email.service';
import { ConfigService } from '@nestjs/config';

// ── Mocks hoisted (sin referencias a vars externas) ──────────────────────────
jest.mock('../../db', () => ({
  db: {
    insert: jest.fn(),
    update: jest.fn(),
    select: jest.fn(),
  },
}));

jest.mock('nodemailer', () => ({
  createTransport: jest.fn().mockReturnValue({
    sendMail: jest.fn().mockResolvedValue({ messageId: 'test-id' }),
  }),
}));

// Referencias locales para manipular mocks en tests
const { db: mockDb } = jest.requireMock('../../db') as {
  db: { insert: jest.Mock; update: jest.Mock; select: jest.Mock };
};

const nodemailerMock = jest.requireMock('nodemailer') as {
  createTransport: jest.Mock;
};

function getMockSendMail(): jest.Mock {
  return nodemailerMock.createTransport.mock.results[0]?.value?.sendMail ?? jest.fn();
}

// Helper para construir mocks de db.select encadenados
function mockSelectChain(result: unknown) {
  return {
    from: jest.fn().mockReturnValue({
      innerJoin: jest.fn().mockReturnValue({
        where: jest.fn().mockResolvedValue(result),
      }),
      where: jest.fn().mockResolvedValue(result),
    }),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Tests unitarios: EmailService
// ─────────────────────────────────────────────────────────────────────────────
describe('HU-11: EmailService (unitarios)', () => {
  let emailService: EmailService;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmailService,
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) => {
              const env: Record<string, string | number> = {
                SMTP_HOST: 'smtp.gmail.com',
                SMTP_PORT: 587,
                SMTP_USER: 'test@sigma.pe',
                SMTP_PASS: 'testpass',
                ALERT_EMAIL_TO: 'liliana@sigma.pe,rrhh@sigma.pe',
              };
              return env[key];
            },
          },
        },
      ],
    }).compile();

    emailService = module.get<EmailService>(EmailService);
  });

  it('enviarAlertaEmo() llama a transporter.sendMail con asunto correcto', async () => {
    await emailService.enviarAlertaEmo({
      nombres: 'Juan',
      apellidos: 'Pérez',
      dni: '12345678',
      fechaVencimiento: '2026-06-15',
      estadoAptitud: 'apto',
      dias: 30,
    });

    const sendMail = getMockSendMail();
    expect(sendMail).toHaveBeenCalledTimes(1);
    const mailOptions = sendMail.mock.calls[0][0];

    expect(mailOptions.subject).toBe('[SIGMA] Alerta EMO: Juan Pérez vence en 30 días');
    expect(mailOptions.to).toBe('liliana@sigma.pe,rrhh@sigma.pe');
    expect(mailOptions.from).toContain('SIGMA - San Martín');
    expect(mailOptions.text).toContain('Juan Pérez');
    expect(mailOptions.text).toContain('DNI: 12345678');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Tests unitarios: EmosAlertService
// ─────────────────────────────────────────────────────────────────────────────
describe('HU-11: EmosAlertService (unitarios)', () => {
  let emosAlertService: EmosAlertService;
  let emailService: jest.Mocked<EmailService>;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmosAlertService,
        {
          provide: EmailService,
          useValue: {
            enviarAlertaEmo: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    emosAlertService = module.get<EmosAlertService>(EmosAlertService);
    emailService = module.get(EmailService);
  });

  // ── Test 1 ───────────────────────────────────────────────────────────────
  it('verificarYEnviarAlertas() → no envía email si ya existe alerta del mismo tipo para ese personal', async () => {
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const vencimiento = new Date(hoy);
    vencimiento.setDate(hoy.getDate() + 10);
    const vencStr = vencimiento.toISOString().split('T')[0];

    const candidato = {
      id: 'emo-uuid-1',
      personalId: 'personal-uuid-1',
      fechaVencimiento: vencStr,
      estadoAptitud: 'apto',
      nombres: 'Juan',
      apellidos: 'Pérez',
      dni: '12345678',
    };

    // 1a query: select candidatos (innerJoin)
    mockDb.select.mockReturnValueOnce(mockSelectChain([candidato]));

    // 2a query: select alertas existentes (where simple)
    mockDb.select.mockReturnValueOnce({
      from: jest.fn().mockReturnValue({
        where: jest.fn().mockResolvedValue([
          { id: 'alerta-existente', personalId: 'personal-uuid-1', diasAnticipacion: 15, leida: false },
        ]),
      }),
    });

    await emosAlertService.verificarYEnviarAlertas();

    expect(mockDb.insert).not.toHaveBeenCalled();
    expect(emailService.enviarAlertaEmo).not.toHaveBeenCalled();
  });

  // ── Test 2 ───────────────────────────────────────────────────────────────
  it('verificarYEnviarAlertas() → llama a emailService.enviarAlertaEmo() cuando no existe alerta previa', async () => {
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const vencimiento = new Date(hoy);
    vencimiento.setDate(hoy.getDate() + 10);
    const vencStr = vencimiento.toISOString().split('T')[0];

    const candidato = {
      id: 'emo-uuid-2',
      personalId: 'personal-uuid-2',
      fechaVencimiento: vencStr,
      estadoAptitud: 'apto',
      nombres: 'María',
      apellidos: 'García',
      dni: '87654321',
    };

    // 1a query: candidatos
    mockDb.select.mockReturnValueOnce(mockSelectChain([candidato]));

    // 2a query: alertas existentes → vacío
    mockDb.select.mockReturnValueOnce({
      from: jest.fn().mockReturnValue({
        where: jest.fn().mockResolvedValue([]),
      }),
    });

    // insert alertaEmo → returning
    mockDb.insert.mockReturnValue({
      values: jest.fn().mockReturnValue({
        returning: jest.fn().mockResolvedValue([{ id: 'alerta-nueva-id' }]),
      }),
    });

    // update alertaEmo enviadaEn
    mockDb.update.mockReturnValue({
      set: jest.fn().mockReturnValue({
        where: jest.fn().mockResolvedValue([]),
      }),
    });

    await emosAlertService.verificarYEnviarAlertas();

    expect(emailService.enviarAlertaEmo).toHaveBeenCalledTimes(1);
    const params = emailService.enviarAlertaEmo.mock.calls[0][0];
    expect(params.dni).toBe('87654321');
    expect(params.dias).toBe(10);
  });

  // ── Test 3 ───────────────────────────────────────────────────────────────
  it('alertasCesanConNuevoCertificado(personalId) → marca leida=true en alertas anteriores del personal', async () => {
    mockDb.update.mockReturnValue({
      set: jest.fn().mockReturnValue({
        where: jest.fn().mockResolvedValue([]),
      }),
    });

    await emosAlertService.alertasCesanConNuevoCertificado('personal-uuid-3');

    expect(mockDb.update).toHaveBeenCalled();
  });

  // ── Test 4 (CLAVE) ───────────────────────────────────────────────────────
  it('EMO con 20 días restantes genera alerta de 30 días (no de 15)', async () => {
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);

    // EMO con vencimiento en 20 días → alerta de 30 días (porque > 15)
    const vencimiento = new Date(hoy);
    vencimiento.setDate(hoy.getDate() + 20);
    const vencStr = vencimiento.toISOString().split('T')[0];

    const candidato = {
      id: 'emo-uuid-4',
      personalId: 'personal-uuid-4',
      fechaVencimiento: vencStr,
      estadoAptitud: 'apto',
      nombres: 'Carlos',
      apellidos: 'López',
      dni: '11111111',
    };

    // 1a query: candidatos
    mockDb.select.mockReturnValueOnce(mockSelectChain([candidato]));

    // 2a query: alertas existentes → vacío (no hay alertas previas)
    mockDb.select.mockReturnValueOnce({
      from: jest.fn().mockReturnValue({
        where: jest.fn().mockResolvedValue([]),
      }),
    });

    const capturedValues: Record<string, unknown>[] = [];

    // insert
    mockDb.insert.mockReturnValue({
      values: jest.fn().mockImplementation((vals: Record<string, unknown>) => {
        capturedValues.push(vals);
        return { returning: jest.fn().mockResolvedValue([{ id: 'alerta-30d-nueva' }]) };
      }),
    });

    // update
    mockDb.update.mockReturnValue({
      set: jest.fn().mockReturnValue({
        where: jest.fn().mockResolvedValue([]),
      }),
    });

    await emosAlertService.verificarYEnviarAlertas();

    // Debe insertar alerta de 30 días (no de 15)
    expect(mockDb.insert).toHaveBeenCalledTimes(1);
    expect(capturedValues[0].diasAnticipacion).toBe(30);
  });

  // ── Test 5 ───────────────────────────────────────────────────────────────
  it('Email service → enviarAlertaEmo() llama a transporter.sendMail con asunto correcto', async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmailService,
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) => {
              const env: Record<string, string | number> = {
                SMTP_HOST: 'smtp.gmail.com',
                SMTP_PORT: 587,
                SMTP_USER: 'test@sigma.pe',
                SMTP_PASS: 'testpass',
                ALERT_EMAIL_TO: 'liliana@sigma.pe',
              };
              return env[key];
            },
          },
        },
      ],
    }).compile();

    const svc = module.get<EmailService>(EmailService);

    await svc.enviarAlertaEmo({
      nombres: 'Ana',
      apellidos: 'Ruiz',
      dni: '22222222',
      fechaVencimiento: '2026-07-01',
      estadoAptitud: 'apto_con_restricciones',
      dias: 15,
    });

    const sendMail = getMockSendMail();
    expect(sendMail).toHaveBeenCalledTimes(1);
    const opts = sendMail.mock.calls[0][0];
    expect(opts.subject).toBe('[SIGMA] Alerta EMO: Ana Ruiz vence en 15 días');
    expect(opts.text).toContain('DNI: 22222222');
    expect(opts.text).toContain('Estado de aptitud: apto_con_restricciones');
  });
});
