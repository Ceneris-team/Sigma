// src/modules/equipos/equipos.service.spec.ts
import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { EquiposService } from './equipos.service';
import { PrismaService } from '../../db/client';

// ── Mock de PrismaService ─────────────────────────────────────────────────────
const prismaMock = {
  equipo: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
  },
  certificadoCalibracion: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
  },
  auditoriaAcciones: {
    create: jest.fn(),
  },
};

// ── Fixtures ──────────────────────────────────────────────────────────────────
const EQUIPO_ID   = '33333333-0002-0002-0002-000000000002';
const USUARIO_ID  = '11111111-0001-0001-0001-000000000001';

const equipoVigente = {
  id: EQUIPO_ID,
  numeroSerie: 'DOS-2023-002',
  nombreModelo: 'SV 104BL',
  marca: 'Svantek',
  estadoCalibracion: 'vigente',
  estadoOperatividad: 'operativo',
  ubicacion: 'en_oficina',
  activo: true,
  tipoEquipo: { id: 'tipo-1', nombre: 'Dosímetro de ruido' },
  certificados: [],
};

const certVigente = {
  id: 'cert-001',
  equipoId: EQUIPO_ID,
  numeroCertificado: 'CAL-2025-DOS-0892',
  laboratorio: 'SGS del Perú',
  fechaEmision: new Date('2025-09-15'),
  fechaVencimiento: new Date('2026-09-15'),
  archivoPdfUrl: '/uploads/certificados/cert.pdf',
  archivoPdfNombre: 'cert.pdf',
  vigente: true,
};

const archivoPdf: Express.Multer.File = {
  fieldname: 'archivo',
  originalname: 'nuevo-cert.pdf',
  encoding: '7bit',
  mimetype: 'application/pdf',
  size: 512 * 1024, // 512 KB
  buffer: Buffer.from('fake-pdf-content'),
  destination: '',
  filename: '',
  path: '',
  stream: null as any,
};

// ── Suite ─────────────────────────────────────────────────────────────────────
describe('EquiposService', () => {
  let service: EquiposService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EquiposService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    service = module.get<EquiposService>(EquiposService);
    jest.clearAllMocks();
  });

  // ── findOne ────────────────────────────────────────────────────────────────
  describe('findOne', () => {
    it('devuelve el equipo cuando existe', async () => {
      prismaMock.equipo.findFirst.mockResolvedValue(equipoVigente);
      const result = await service.findOne(EQUIPO_ID);
      expect(result.id).toBe(EQUIPO_ID);
    });

    it('lanza NotFoundException si el equipo no existe', async () => {
      prismaMock.equipo.findFirst.mockResolvedValue(null);
      await expect(service.findOne('uuid-inexistente')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ── getCertificadoVigente ──────────────────────────────────────────────────
  describe('getCertificadoVigente', () => {
    it('devuelve el certificado vigente cuando existe', async () => {
      prismaMock.equipo.findFirst.mockResolvedValue(equipoVigente);
      prismaMock.certificadoCalibracion.findFirst.mockResolvedValue(certVigente);

      const result = await service.getCertificadoVigente(EQUIPO_ID);
      expect(result.numeroCertificado).toBe('CAL-2025-DOS-0892');
    });

    it('devuelve mensaje informativo si no hay certificado', async () => {
      prismaMock.equipo.findFirst.mockResolvedValue(equipoVigente);
      prismaMock.certificadoCalibracion.findFirst.mockResolvedValue(null);

      const result = await service.getCertificadoVigente(EQUIPO_ID);
      expect(result).toHaveProperty('mensaje');
      expect(result.mensaje).toContain('no tiene certificado');
    });
  });

  // ── cargarCertificado ──────────────────────────────────────────────────────
  describe('cargarCertificado', () => {
    const dto = {
      numeroCertificado: 'CAL-2026-DOS-0001',
      laboratorio: 'SGS del Perú',
      fechaEmision: '2026-01-10',
      fechaVencimiento: '2027-01-10',
    };

    beforeEach(() => {
      // El equipo existe
      prismaMock.equipo.findFirst.mockResolvedValue(equipoVigente);
      // El create devuelve el nuevo certificado con el equipo actualizado
      prismaMock.certificadoCalibracion.create.mockResolvedValue({
        ...certVigente,
        numeroCertificado: dto.numeroCertificado,
        equipo: {
          id: EQUIPO_ID,
          numeroSerie: 'DOS-2023-002',
          estadoCalibracion: 'vigente', // trigger lo actualizó
          fechaProximaCalibracion: new Date('2027-01-10'),
        },
      });
      prismaMock.auditoriaAcciones.create.mockResolvedValue({});
    });

    it('crea el certificado y registra auditoría', async () => {
      const result = await service.cargarCertificado(
        EQUIPO_ID, dto, archivoPdf, USUARIO_ID,
      );
      expect(prismaMock.certificadoCalibracion.create).toHaveBeenCalledTimes(1);
      expect(prismaMock.auditoriaAcciones.create).toHaveBeenCalledTimes(1);
      expect(result.numeroCertificado).toBe(dto.numeroCertificado);
    });

    it('el create se llama con vigente = TRUE (el trigger rota el anterior)', async () => {
      await service.cargarCertificado(EQUIPO_ID, dto, archivoPdf, USUARIO_ID);
      const createCall = prismaMock.certificadoCalibracion.create.mock.calls[0][0];
      expect(createCall.data.vigente).toBe(true);
    });

    it('lanza BadRequestException si fechaVencimiento <= fechaEmision', async () => {
      const dtoInvalido = { ...dto, fechaVencimiento: '2026-01-09' };
      await expect(
        service.cargarCertificado(EQUIPO_ID, dtoInvalido, archivoPdf, USUARIO_ID),
      ).rejects.toThrow(BadRequestException);
    });

    it('lanza BadRequestException si fechas son iguales', async () => {
      const dtoInvalido = { ...dto, fechaVencimiento: dto.fechaEmision };
      await expect(
        service.cargarCertificado(EQUIPO_ID, dtoInvalido, archivoPdf, USUARIO_ID),
      ).rejects.toThrow(BadRequestException);
    });

    it('lanza NotFoundException si el equipo no existe', async () => {
      prismaMock.equipo.findFirst.mockResolvedValue(null);
      await expect(
        service.cargarCertificado('uuid-falso', dto, archivoPdf, USUARIO_ID),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ── PdfFilePipe (validación de archivo) ────────────────────────────────────
  describe('PdfFilePipe', () => {
    // Import inline para no requerir módulo separado en este archivo
    const { PdfFilePipe } = require('./pipes/pdf-file.pipe');
    let pipe: any;
    beforeEach(() => { pipe = new PdfFilePipe(); });

    it('pasa un PDF válido de 512 KB', () => {
      expect(() => pipe.transform(archivoPdf)).not.toThrow();
    });

    it('rechaza si no hay archivo', () => {
      expect(() => pipe.transform(undefined)).toThrow(BadRequestException);
    });

    it('rechaza archivo que no es PDF', () => {
      const noEsPdf = { ...archivoPdf, mimetype: 'image/png' };
      expect(() => pipe.transform(noEsPdf)).toThrow(BadRequestException);
    });

    it('rechaza archivos mayores a 10 MB', () => {
      const grande = { ...archivoPdf, size: 11 * 1024 * 1024 };
      expect(() => pipe.transform(grande)).toThrow(BadRequestException);
    });

    it('acepta exactamente 10 MB', () => {
      const exacto = { ...archivoPdf, size: 10 * 1024 * 1024 };
      expect(() => pipe.transform(exacto)).not.toThrow();
    });
  });
});