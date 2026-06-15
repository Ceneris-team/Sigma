// src/modules/equipos/equipos.service.spec.ts

import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { EquiposService } from './equipos.service';
import { CalibracionAlertService } from './services/calibracion-alert.service';
import { DB } from '../../db/tokens';

// ── Mock del cliente Drizzle ──────────────────────────────────────────────────
const dbMock = {
  select: jest.fn(),
  insert: jest.fn(),
  update: jest.fn(),   // ← nuevo: alertasCesan hace un UPDATE
};

// ── Mock de CalibracionAlertService ──────────────────────────────────────────
const calibracionAlertMock = {
  alertasCesanConNuevoCertificado: jest.fn().mockResolvedValue(undefined),
};

// ── Fixtures ──────────────────────────────────────────────────────────────────
const EQUIPO_ID  = '33333333-0002-0002-0002-000000000002';
const USUARIO_ID = 'f02f3ff3-ebdd-48b0-9192-8ec890f34d94';

const equipoRow = {
  id: EQUIPO_ID,
  numeroSerie: 'DOS-2023-002',
  nombreModelo: 'SV 104BL',
  marca: 'Svantek',
  estadoCalibracion: 'vigente',
  estadoOperatividad: 'operativo',
  ubicacion: 'en_oficina',
  activo: true,
};

const certRow = {
  id: 'cert-001',
  equipoId: EQUIPO_ID,
  numeroCertificado: 'CAL-2025-DOS-0892',
  laboratorio: 'SGS del Perú',
  fechaEmision: '2025-09-15',
  fechaVencimiento: '2026-09-15',
  archivoPdfUrl: '/uploads/certificados/cert.pdf',
  archivoPdfNombre: 'cert.pdf',
  vigente: true,
};

const archivoPdf: Express.Multer.File = {
  fieldname: 'archivo',
  originalname: 'nuevo-cert.pdf',
  encoding: '7bit',
  mimetype: 'application/pdf',
  size: 512 * 1024,
  buffer: Buffer.from('fake-pdf'),
  destination: '',
  filename: '',
  path: '',
  stream: null as any,
};

// ── Helpers de mock ───────────────────────────────────────────────────────────

const mockSelect = (result: any[]) => ({
  from: jest.fn().mockReturnValue({
    where: jest.fn().mockReturnValue({
      limit: jest.fn().mockResolvedValue(result),
    }),
    innerJoin: jest.fn().mockReturnValue({
      where: jest.fn().mockReturnValue({
        limit: jest.fn().mockResolvedValue(result),
      }),
    }),
  }),
  innerJoin: jest.fn().mockReturnValue({
    where: jest.fn().mockReturnValue({
      limit: jest.fn().mockResolvedValue(result),
    }),
  }),
});

const mockInsert = (result: any[]) => ({
  values: jest.fn().mockReturnValue({
    returning: jest.fn().mockResolvedValue(result),
  }),
});

// INSERT sin returning (auditoría)
const mockInsertVoid = () => ({
  values: jest.fn().mockResolvedValue([]),
});

// ── Suite ─────────────────────────────────────────────────────────────────────
describe('EquiposService', () => {
  let service: EquiposService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EquiposService,
        { provide: DB,                     useValue: dbMock },
        { provide: CalibracionAlertService, useValue: calibracionAlertMock },
      ],
    }).compile();

    service = module.get<EquiposService>(EquiposService);
    jest.clearAllMocks();

    // Resetear el mock de alertasCesan en cada test
    calibracionAlertMock.alertasCesanConNuevoCertificado.mockResolvedValue(undefined);
  });

  // ── obtenerPorId ──────────────────────────────────────────────────────────
  describe('obtenerPorId', () => {
    it('lanza NotFoundException si el equipo no existe', async () => {
      dbMock.select.mockReturnValue(mockSelect([]));
      await expect(service.obtenerPorId('uuid-falso')).rejects.toThrow(NotFoundException);
    });
  });

  // ── getCertificadoVigente ─────────────────────────────────────────────────
  describe('getCertificadoVigente', () => {
    it('devuelve el certificado vigente cuando existe', async () => {
      dbMock.select
        .mockReturnValueOnce(mockSelect([{ id: EQUIPO_ID }]))
        .mockReturnValueOnce(mockSelect([certRow]));

      const result = await service.getCertificadoVigente(EQUIPO_ID);
      expect(result).toHaveProperty('numeroCertificado', 'CAL-2025-DOS-0892');
    });

    it('devuelve mensaje informativo si no hay certificado', async () => {
      dbMock.select
        .mockReturnValueOnce(mockSelect([{ id: EQUIPO_ID }]))
        .mockReturnValueOnce(mockSelect([]));

      const result = await service.getCertificadoVigente(EQUIPO_ID);
      expect(result).toHaveProperty('mensaje');
      expect((result as any).mensaje).toContain('no tiene certificado');
    });
  });

  // ── cargarCertificado ─────────────────────────────────────────────────────
  describe('cargarCertificado', () => {
    const dto = {
      numeroCertificado: 'CAL-2026-DOS-0001',
      laboratorio:       'SGS del Perú',
      fechaEmision:      '2026-01-10',
      fechaVencimiento:  '2027-01-10',
    };

    it('llama a INSERT dos veces (certificado + auditoría) y limpia alertas', async () => {
      dbMock.select
        .mockReturnValueOnce(mockSelect([{ id: EQUIPO_ID }]))   // assertEquipoExiste
        .mockReturnValueOnce(mockSelect([{                       // obtenerPorId
          equipos:      equipoRow,
          tipos_equipo: { id: 'tipo-001', nombre: 'Dosímetro de ruido' },
        }]))
        .mockReturnValueOnce(mockSelect([certRow]));             // cert vigente en obtenerPorId

      dbMock.insert
        .mockReturnValueOnce(mockInsert([{ ...certRow, numeroCertificado: dto.numeroCertificado }]))
        .mockReturnValueOnce(mockInsertVoid());

      await service.cargarCertificado(EQUIPO_ID, dto, archivoPdf, USUARIO_ID);

      expect(dbMock.insert).toHaveBeenCalledTimes(2);
      expect(calibracionAlertMock.alertasCesanConNuevoCertificado)
        .toHaveBeenCalledWith(EQUIPO_ID);
    });

    it('no llama a alertasCesan si falla la validación de fechas', async () => {
      dbMock.select.mockReturnValueOnce(mockSelect([{ id: EQUIPO_ID }]));

      await expect(
        service.cargarCertificado(
          EQUIPO_ID,
          { ...dto, fechaVencimiento: '2026-01-09' },
          archivoPdf,
          USUARIO_ID,
        ),
      ).rejects.toThrow(BadRequestException);

      expect(calibracionAlertMock.alertasCesanConNuevoCertificado).not.toHaveBeenCalled();
    });

    it('lanza BadRequestException si las fechas son iguales', async () => {
      dbMock.select.mockReturnValueOnce(mockSelect([{ id: EQUIPO_ID }]));

      await expect(
        service.cargarCertificado(
          EQUIPO_ID,
          { ...dto, fechaVencimiento: dto.fechaEmision },
          archivoPdf,
          USUARIO_ID,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('lanza NotFoundException si el equipo no existe', async () => {
      dbMock.select.mockReturnValueOnce(mockSelect([]));

      await expect(
        service.cargarCertificado('uuid-falso', dto, archivoPdf, USUARIO_ID),
      ).rejects.toThrow(NotFoundException);

      expect(calibracionAlertMock.alertasCesanConNuevoCertificado).not.toHaveBeenCalled();
    });
  });

  // ── PdfFilePipe ───────────────────────────────────────────────────────────
  describe('PdfFilePipe', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { PdfFilePipe } = require('./pipes/pdf-file.pipe');
    let pipe: any;
    beforeEach(() => { pipe = new PdfFilePipe(); });

    it('acepta un PDF válido de 512 KB', () => {
      expect(() => pipe.transform(archivoPdf)).not.toThrow();
    });

    it('rechaza si no hay archivo', () => {
      expect(() => pipe.transform(undefined)).toThrow(BadRequestException);
    });

    it('rechaza archivo que no es PDF', () => {
      expect(() => pipe.transform({ ...archivoPdf, mimetype: 'image/png' })).toThrow(BadRequestException);
    });

    it('rechaza archivos mayores a 10 MB', () => {
      expect(() => pipe.transform({ ...archivoPdf, size: 11 * 1024 * 1024 })).toThrow(BadRequestException);
    });

    it('acepta exactamente 10 MB', () => {
      expect(() => pipe.transform({ ...archivoPdf, size: 10 * 1024 * 1024 })).not.toThrow();
    });
  });
});