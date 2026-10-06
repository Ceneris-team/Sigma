import { Test, TestingModule } from '@nestjs/testing';
import { PersonalService } from './personal.service';
import { DB } from '../../db/tokens';
import { CenerisDbService } from '../emos-sync/services/ceneris-db.service';

const mockDb = {};

function toDateStr(d: Date): string {
  return d.toISOString().split('T')[0];
}

function relativeDate(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return toDateStr(d);
}

describe('PersonalService', () => {
  let service: PersonalService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PersonalService,
        { provide: DB, useValue: mockDb },
        { provide: CenerisDbService, useValue: {} },
      ],
    }).compile();

    service = module.get<PersonalService>(PersonalService);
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
});
