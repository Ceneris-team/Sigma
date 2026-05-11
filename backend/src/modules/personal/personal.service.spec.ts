import { Test, TestingModule } from '@nestjs/testing';
import { PersonalService, EmoPersonalItem } from './personal.service';
import { DB } from '../../db/tokens';

const mockDb = {};

function toDateStr(d: Date): string {
  return d.toISOString().split('T')[0];
}

function relativeDate(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return toDateStr(d);
}

function makeItem(overrides: Partial<EmoPersonalItem> = {}): EmoPersonalItem {
  return {
    personalId: 'uuid-001',
    nombres: 'Juan',
    apellidos: 'Pérez',
    dni: '12345678',
    cargo: 'Monitorista',
    emoId: 'emo-001',
    fechaEmision: '2024-01-01',
    fechaVencimiento: relativeDate(60),
    estadoAptitud: 'apto',
    estadoEmo: 'vigente',
    diasParaVencer: 60,
    restricciones: null,
    vigente: true,
    ...overrides,
  };
}

describe('PersonalService', () => {
  let service: PersonalService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [PersonalService, { provide: DB, useValue: mockDb }],
    }).compile();

    service = module.get<PersonalService>(PersonalService);
  });

  // ── SM-87 Test 1: getEmosResumen estructura ───────────────────────────────

  describe('getEmosResumen()', () => {
    it('retorna estructura correcta con todos los campos del resumen', async () => {
      const mockItems: EmoPersonalItem[] = [
        makeItem({ estadoEmo: 'vigente', estadoAptitud: 'apto' }),
        makeItem({ personalId: 'uuid-002', estadoEmo: 'vigente', estadoAptitud: 'apto_con_restricciones' }),
        makeItem({ personalId: 'uuid-003', estadoEmo: 'vigente', estadoAptitud: 'no_apto' }),
        makeItem({ personalId: 'uuid-004', estadoEmo: 'por_vencer', estadoAptitud: 'apto' }),
        makeItem({ personalId: 'uuid-005', estadoEmo: 'vencido', estadoAptitud: 'apto' }),
        makeItem({ personalId: 'uuid-006', estadoEmo: 'sin_emo', estadoAptitud: null, emoId: null }),
      ];

      jest.spyOn(service, 'getEmosPersonal').mockResolvedValue(mockItems);
      jest.spyOn(service as any, 'fetchUltimaSincronizacion').mockResolvedValue(null);

      const resumen = await service.getEmosResumen();

      expect(resumen).toHaveProperty('totalPersonal');
      expect(resumen).toHaveProperty('aptosCampo');
      expect(resumen).toHaveProperty('porVencer');
      expect(resumen).toHaveProperty('vencidos');
      expect(resumen).toHaveProperty('sinEmo');
      expect(resumen).toHaveProperty('ultimaSincronizacion');

      expect(resumen.totalPersonal).toBe(6);
      // apto vigente + apto_con_restricciones vigente = 2 (no_apto vigente no cuenta)
      expect(resumen.aptosCampo).toBe(2);
      expect(resumen.porVencer).toBe(1);
      expect(resumen.vencidos).toBe(1);
      expect(resumen.sinEmo).toBe(1);
      expect(resumen.ultimaSincronizacion).toBeNull();
    });
  });

  // ── SM-87 Tests 2-5: calcularEstadoEmo ───────────────────────────────────

  describe('calcularEstadoEmo()', () => {
    it('retorna "sin_emo" cuando no hay fecha_vencimiento', () => {
      expect(service.calcularEstadoEmo(null)).toBe('sin_emo');
    });

    it('retorna "vencido" cuando fecha_vencimiento < hoy', () => {
      const ayer = relativeDate(-1);
      expect(service.calcularEstadoEmo(ayer)).toBe('vencido');
    });

    it('retorna "vencido" cuando fecha_vencimiento es hace 30 días', () => {
      const hace30 = relativeDate(-30);
      expect(service.calcularEstadoEmo(hace30)).toBe('vencido');
    });

    it('retorna "por_vencer" cuando faltan exactamente 30 días', () => {
      const en30 = relativeDate(30);
      expect(service.calcularEstadoEmo(en30)).toBe('por_vencer');
    });

    it('retorna "por_vencer" cuando faltan 15 días', () => {
      const en15 = relativeDate(15);
      expect(service.calcularEstadoEmo(en15)).toBe('por_vencer');
    });

    it('retorna "por_vencer" cuando vence hoy (0 días)', () => {
      const hoy = relativeDate(0);
      expect(service.calcularEstadoEmo(hoy)).toBe('por_vencer');
    });

    it('retorna "vigente" cuando faltan más de 30 días', () => {
      const en60 = relativeDate(60);
      expect(service.calcularEstadoEmo(en60)).toBe('vigente');
    });

    it('retorna "vigente" cuando faltan exactamente 31 días', () => {
      const en31 = relativeDate(31);
      expect(service.calcularEstadoEmo(en31)).toBe('vigente');
    });
  });

  // ── SM-87 Test 6: getEmosPersonal sin campos clínicos ────────────────────

  describe('getEmosPersonal()', () => {
    it('no retorna campos clínicos en ningún elemento de la respuesta', async () => {
      const mockPersona = {
        id: 'uuid-001',
        dni: '12345678',
        nombres: 'Juan',
        apellidos: 'Pérez',
        cargo: 'Monitorista',
      };
      const mockEmo = {
        id: 'emo-001',
        personalId: 'uuid-001',
        fechaEmision: '2024-01-01',
        fechaVencimiento: relativeDate(90),
        estadoAptitud: 'apto' as const,
        restricciones: null,
        vigente: true,
      };

      jest.spyOn(service as any, 'fetchPersonalActivo').mockResolvedValue([mockPersona]);
      jest.spyOn(service as any, 'fetchUltimosEmos').mockResolvedValue([mockEmo]);

      const items = await service.getEmosPersonal();

      expect(items).toHaveLength(1);
      expect(items[0]).not.toHaveProperty('datosClinicosJson');
      expect(items[0]).not.toHaveProperty('archivoPdf');
      expect(items[0]).not.toHaveProperty('tipoEmo');
      expect(items[0]).not.toHaveProperty('stagingId');

      // Verifica que sí tiene los campos esperados
      expect(items[0]).toHaveProperty('personalId');
      expect(items[0]).toHaveProperty('estadoAptitud');
      expect(items[0]).toHaveProperty('estadoEmo');
      expect(items[0]).toHaveProperty('fechaVencimiento');
    });
  });
});
