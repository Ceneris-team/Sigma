// src/modules/cronograma/cronograma.controller.hu15.spec.ts
//
// Tests del controller — verifica HTTP status codes, rutas y que el
// controller llama al service con los parámetros correctos.
// NO levanta Postgres — el service está mockeado.
//
// Correr: npx jest cronograma.controller.hu15 --no-coverage

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import supertest from 'supertest';
import { CronogramaController } from './cronograma.controller';
import { CronogramaService } from './cronograma.service';

/** Cuerpo JSON de la respuesta HTTP (supertest lo tipa como `any`). */
type Cuerpo = Record<string, unknown>;

// ── Mock del service ──────────────────────────────────────────────────────────

const PROYECTO_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const DIA_ID = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

const mockDia = {
  id: DIA_ID,
  proyecto_id: PROYECTO_ID,
  fecha: '2026-06-05',
  tipo_dia: 'campo',
  notas: null,
  registrado_por: null,
  created_at: new Date().toISOString(),
};

const mockService = {
  previewBloques: jest.fn(),
  activarCronograma: jest.fn(),
  getBloquesByProyecto: jest.fn().mockResolvedValue([]),
  registrarDiasCampo: jest.fn().mockResolvedValue({
    insertados: 2,
    duplicados: [],
    dias: [mockDia],
  }),
  getDiasCampo: jest.fn().mockResolvedValue({
    proyecto_id: PROYECTO_ID,
    total: 1,
    dias: [mockDia],
  }),
  eliminarDiaCampo: jest.fn().mockResolvedValue({
    message: 'Día de campo 2026-06-05 eliminado correctamente.',
    dia_eliminado: { id: DIA_ID, fecha: '2026-06-05' },
    dias_restantes: 0,
  }),
};

// ── Setup ─────────────────────────────────────────────────────────────────────

describe('CronogramaController — HU-15 (HTTP)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CronogramaController],
      providers: [{ provide: CronogramaService, useValue: mockService }],
    }).compile();

    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });
  beforeEach(() => {
    jest.clearAllMocks();
  });

  // ── GET /bloques ────────────────────────────────────────────────────────────

  describe('GET /cronograma/proyectos/:id/bloques', () => {
    it('devuelve 200 con array de bloques', async () => {
      mockService.getBloquesByProyecto.mockResolvedValueOnce([
        {
          tipo_bloque: 'campo',
          fecha_inicio: '2026-06-05',
          fecha_fin: '2026-06-20',
          orden: 3,
          duracion_dias: 16,
        },
      ]);

      const res = await supertest(app.getHttpServer()).get(
        `/cronograma/proyectos/${PROYECTO_ID}/bloques`,
      );

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(mockService.getBloquesByProyecto).toHaveBeenCalledWith(
        PROYECTO_ID,
      );
    });

    it('devuelve 400 si proyectoId no es UUID válido', async () => {
      const res = await supertest(app.getHttpServer()).get(
        '/cronograma/proyectos/no-es-uuid/bloques',
      );
      expect(res.status).toBe(400);
    });
  });

  // ── POST /dias-campo dadadad────────────────────────────────────────────────────────

  describe('POST /cronograma/proyectos/:id/dias-campo', () => {
    it('devuelve 201 con insertados y dias al enviar fechas válidas', async () => {
      const res = await supertest(app.getHttpServer())
        .post(`/cronograma/proyectos/${PROYECTO_ID}/dias-campo`)
        .send({ fechas: ['2026-06-05', '2026-06-06'] });

      expect(res.status).toBe(201);
      expect((res.body as Cuerpo).insertados).toBe(2);
      expect(Array.isArray((res.body as Cuerpo).dias)).toBe(true);
      expect(mockService.registrarDiasCampo).toHaveBeenCalledWith(
        PROYECTO_ID,
        expect.objectContaining({ fechas: ['2026-06-05', '2026-06-06'] }),
        null, // usuarioId: la prueba no envía JWT, el controller pasa null
      );
    });

    it('devuelve 400 si fechas está vacío', async () => {
      const res = await supertest(app.getHttpServer())
        .post(`/cronograma/proyectos/${PROYECTO_ID}/dias-campo`)
        .send({ fechas: [] });
      expect(res.status).toBe(400);
    });

    it('devuelve 400 si fechas no es array', async () => {
      const res = await supertest(app.getHttpServer())
        .post(`/cronograma/proyectos/${PROYECTO_ID}/dias-campo`)
        .send({ fechas: '2026-06-05' });
      expect(res.status).toBe(400);
    });

    it('devuelve 400 si una fecha no tiene formato YYYY-MM-DD', async () => {
      const res = await supertest(app.getHttpServer())
        .post(`/cronograma/proyectos/${PROYECTO_ID}/dias-campo`)
        .send({ fechas: ['05/06/2026'] });
      expect(res.status).toBe(400);
    });

    it('devuelve 400 si proyectoId no es UUID válido', async () => {
      const res = await supertest(app.getHttpServer())
        .post('/cronograma/proyectos/no-es-uuid/dias-campo')
        .send({ fechas: ['2026-06-05'] });
      expect(res.status).toBe(400);
    });

    it('acepta notas opcionales', async () => {
      const res = await supertest(app.getHttpServer())
        .post(`/cronograma/proyectos/${PROYECTO_ID}/dias-campo`)
        .send({ fechas: ['2026-06-05'], notas: 'Jornada larga' });

      expect(res.status).toBe(201);
      expect(mockService.registrarDiasCampo).toHaveBeenCalledWith(
        PROYECTO_ID,
        expect.objectContaining({ notas: 'Jornada larga' }),
        null,
      );
    });
  });

  // ── GET /dias-campo ─────────────────────────────────────────────────────────

  describe('GET /cronograma/proyectos/:id/dias-campo', () => {
    it('devuelve 200 con total y dias', async () => {
      const res = await supertest(app.getHttpServer()).get(
        `/cronograma/proyectos/${PROYECTO_ID}/dias-campo`,
      );

      expect(res.status).toBe(200);
      expect((res.body as Cuerpo).total).toBe(1);
      expect((res.body as Cuerpo).proyecto_id).toBe(PROYECTO_ID);
      expect(mockService.getDiasCampo).toHaveBeenCalledWith(PROYECTO_ID);
    });

    it('devuelve 400 si proyectoId no es UUID', async () => {
      const res = await supertest(app.getHttpServer()).get(
        '/cronograma/proyectos/no-es-uuid/dias-campo',
      );
      expect(res.status).toBe(400);
    });
  });

  // ── DELETE /dias-campo/:diaId ───────────────────────────────────────────────

  describe('DELETE /cronograma/proyectos/:id/dias-campo/:diaId', () => {
    it('devuelve 200 con mensaje y dias_restantes', async () => {
      const res = await supertest(app.getHttpServer()).delete(
        `/cronograma/proyectos/${PROYECTO_ID}/dias-campo/${DIA_ID}`,
      );

      expect(res.status).toBe(200);
      expect((res.body as Cuerpo).dias_restantes).toBe(0);
      expect((res.body as Cuerpo).message).toContain('eliminado');
      expect(mockService.eliminarDiaCampo).toHaveBeenCalledWith(
        PROYECTO_ID,
        DIA_ID,
      );
    });

    it('devuelve 400 si diaId no es UUID', async () => {
      const res = await supertest(app.getHttpServer()).delete(
        `/cronograma/proyectos/${PROYECTO_ID}/dias-campo/no-es-uuid`,
      );
      expect(res.status).toBe(400);
    });

    it('devuelve 400 si proyectoId no es UUID', async () => {
      const res = await supertest(app.getHttpServer()).delete(
        `/cronograma/proyectos/no-es-uuid/dias-campo/${DIA_ID}`,
      );
      expect(res.status).toBe(400);
    });
  });
});
