import * as dotenv from 'dotenv';
import * as path from 'path';
// Cargar .env antes de que cualquier servicio use ConfigService
dotenv.config({ path: path.join(__dirname, '../../../.env') });

import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { CenerisDbService } from './services/ceneris-db.service';
import { EmosSyncService } from './services/emos-sync.service';
import { emos } from '../../db/schema';

// Intercepta el módulo db antes de que lo cargue EmosSyncService
jest.mock('../../db', () => ({
  db: {
    insert: jest.fn(),
    update: jest.fn(),
    select: jest.fn(),
  },
}));

// ─────────────────────────────────────────────────────────────────────────────
// Tests de integración: CenerisDbService conecta a ceneris-db real en Render
// ─────────────────────────────────────────────────────────────────────────────
describe('HT-03: CenerisDbService (integración)', () => {
  let service: CenerisDbService;

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CenerisDbService,
        {
          provide: ConfigService,
          useValue: { get: (key: string) => process.env[key] },
        },
      ],
    }).compile();

    service = module.get<CenerisDbService>(CenerisDbService);
    service.onModuleInit();
  });

  afterAll(async () => {
    await service.onModuleDestroy();
  });

  it('getEstadoConexion() retorna true cuando ceneris-db responde', async () => {
    const online = await service.getEstadoConexion();
    expect(online).toBe(true);
  }, 10000);

  it('getEmosPorDni() retorna datos correctos para un DNI real', async () => {
    const todos = await service.getAllEmosVigentes();
    expect(todos.length).toBeGreaterThan(0);

    const primerDni = todos[0].dni;
    const resultado = await service.getEmosPorDni(primerDni);

    expect(resultado).not.toBeNull();
    expect(resultado!.dni).toBe(primerDni);
    // Verificar shape: sin datos clínicos ni campos sensibles
    expect(resultado).not.toHaveProperty('datosClinicosJson');
    expect(resultado).not.toHaveProperty('confirmado_por_habilitador');
    expect(resultado).toHaveProperty('aptitud');
    expect(resultado).toHaveProperty('fechaVencimiento');
    expect(resultado).toHaveProperty('restriccion');
  }, 15000);
});

// ─────────────────────────────────────────────────────────────────────────────
// Tests unitarios: EmosSyncService con mocks de db y CenerisDbService
// ─────────────────────────────────────────────────────────────────────────────
describe('HT-03: EmosSyncService (unitarios)', () => {
  let emosSyncService: EmosSyncService;
  let cenerisDbService: jest.Mocked<CenerisDbService>;

  const mockSyncLogRecord = {
    id: 1,
    iniciadoEn: new Date('2026-05-06T00:00:00Z'),
    finalizadoEn: null,
    trigger: 'cron',
    usuarioId: null,
    totalProcesados: 0,
    totalNuevos: 0,
    totalActualizados: 0,
    totalDescartados: 0,
    estado: 'en_proceso',
    observaciones: null,
  };

  beforeEach(async () => {
    const { db } = require('../../db');

    // Mock insert → values → returning
    (db.insert as jest.Mock).mockReturnValue({
      values: jest.fn().mockReturnValue({
        returning: jest.fn().mockResolvedValue([mockSyncLogRecord]),
      }),
    });

    // Mock update → set → where
    (db.update as jest.Mock).mockReturnValue({
      set: jest.fn().mockReturnValue({
        where: jest.fn().mockResolvedValue([]),
      }),
    });

    // Mock select → from → orderBy → limit  (para getEstadoSync)
    (db.select as jest.Mock).mockReturnValue({
      from: jest.fn().mockReturnValue({
        orderBy: jest.fn().mockReturnValue({
          limit: jest.fn().mockResolvedValue([]),
        }),
        where: jest.fn().mockResolvedValue([]),
      }),
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmosSyncService,
        {
          provide: CenerisDbService,
          useValue: {
            getEstadoConexion: jest.fn(),
            getAllEmosVigentes: jest.fn(),
          },
        },
      ],
    }).compile();

    emosSyncService = module.get<EmosSyncService>(EmosSyncService);
    cenerisDbService = module.get(CenerisDbService);
  });

  it('ejecutarSincronizacion() crea registro en emos_sync_log y retorna syncLogId', async () => {
    cenerisDbService.getEstadoConexion.mockResolvedValue(false);

    const resultado = await emosSyncService.ejecutarSincronizacion('cron');

    expect(resultado).toHaveProperty('syncLogId', 1);
    expect(resultado).toHaveProperty('iniciadoEn');
    expect(resultado).toHaveProperty('estado');
    expect(['completado', 'offline', 'error']).toContain(resultado.estado);
  });

  it('tabla emos no contiene campo datos_clinicos', () => {
    const columnasEmos = Object.keys(emos);
    expect(columnasEmos).not.toContain('datosClinicos');
    expect(columnasEmos).not.toContain('datosClinicosJson');
    expect(columnasEmos).not.toContain('datos_clinicos_json');
  });

  it('getEstadoSync() retorna online=false cuando ceneris-db no responde', async () => {
    cenerisDbService.getEstadoConexion.mockResolvedValue(false);

    const estado = await emosSyncService.getEstadoSync();

    expect(estado.online).toBe(false);
    expect(estado).toHaveProperty('ultimoSync');
  });
});
