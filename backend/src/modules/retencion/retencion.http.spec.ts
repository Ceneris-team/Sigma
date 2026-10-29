import { UnauthorizedException, ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { RetencionController } from './retencion.controller';
import { RetencionService } from './retencion.service';
import { RetencionFilter } from './retencion.filter';
import { ConfiguracionEspacioService } from '../configuracion-espacio/configuracion-espacio.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermisosGuard } from '../../common/guards/permisos.guard';
import { exigirAdministrarPrograma } from '../../common/acceso-programa';

describe('HU-SA65 · contrato HTTP, roles y validación', () => {
  let app: INestApplication;
  const service = { estado: jest.fn().mockResolvedValue({ politicas: [] }), guardar: jest.fn().mockResolvedValue({}),
    bloquear: jest.fn().mockResolvedValue({}), liberar: jest.fn().mockResolvedValue({}), ejecutar: jest.fn().mockResolvedValue({}) };
  beforeAll(async () => {
    const module = await Test.createTestingModule({ controllers: [RetencionController], providers: [
      { provide: RetencionService, useValue: service },
      { provide: ConfiguracionEspacioService, useValue: { programaAdministrable: async (codigo, actor) => {
        const programa = { id: codigo, nombre: 'QA' }; exigirAdministrarPrograma(actor, programa); return programa;
      } } },
    ] }).overrideGuard(JwtAuthGuard).useValue({ canActivate(context) {
      const req = context.switchToHttp().getRequest();
      if (!req.headers['x-qa-rol']) throw new UnauthorizedException();
      req.user = { sub: '22222222-2222-4222-8222-222222222222', rolNombre: req.headers['x-qa-rol'], programaId: 'propia' };
      return true;
    } }).overrideGuard(PermisosGuard).useValue({ canActivate: () => true }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new RetencionFilter(app.get(HttpAdapterHost)));
    await app.init();
  });
  afterAll(async () => { await app.close(); });
  beforeEach(() => { jest.clearAllMocks(); });
  const ruta = '/configuracion-espacio/propia/retencion';
  it('exige sesión', () => request(app.getHttpServer()).get(ruta).expect(401));
  it('rechaza al monitorista con el guard real de roles', () => request(app.getHttpServer()).get(ruta).set('x-qa-rol','monitorista').expect(403));
  it('rechaza administrador de otra organización', () => request(app.getHttpServer()).get('/configuracion-espacio/ajena/retencion').set('x-qa-rol','administrador').expect(403));
  it('permite administrador de su organización', () => request(app.getHttpServer()).get(ruta).set('x-qa-rol','administrador').expect(200));
  it('permite al owner administrar otra organización', () => request(app.getHttpServer()).get('/configuracion-espacio/ajena/retencion').set('x-qa-rol','owner').expect(200));
  it('valida plazo, activación y versión antes de guardar', async () => {
    await request(app.getHttpServer()).put(`${ruta}/politicas/fotos`).set('x-qa-rol','administrador').send({ dias: 0, activa: 'si', version: -1 }).expect(400);
    expect(service.guardar).not.toHaveBeenCalled();
  });
  it('rechaza campos no autorizados y motivos vacíos', async () => {
    await request(app.getHttpServer()).post(`${ruta}/bloqueos`).set('x-qa-rol','administrador').send({ motivo: '  ', programaId: 'ajena' }).expect(400);
    expect(service.bloquear).not.toHaveBeenCalled();
  });
  it('muestra conflicto legible ante un bloqueo legal de PostgreSQL encapsulado por Drizzle', async () => {
    service.ejecutar.mockRejectedValueOnce(Object.assign(new Error('Consulta fallida'), {
      cause: Object.assign(new Error('RETENCION_LEGAL: protegido'), { code: 'P0001' }),
    }));
    const res = await request(app.getHttpServer()).post(`${ruta}/ejecutar`).set('x-qa-rol','administrador').expect(409);
    expect(res.body.message).toContain('retención legal activa');
  });
});
