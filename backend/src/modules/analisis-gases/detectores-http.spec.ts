import { ALMACENAMIENTO_FIXTURE } from '../../../test/almacenamiento-fixture';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AnalisisDatosController } from './analisis-datos.controller';
import { AnalisisDatosService } from './analisis-datos.service';
import { AnalisisDatosAsistenteService } from './asistente/analisis-datos-asistente.service';
import { AnalisisDatosReporteService } from './reporte/analisis-datos-reporte.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuloActivoGuard } from '../../common/guards/modulo-activo.guard';
import { ModulosActivosService } from '../configuracion-espacio/modulos-activos.service';

describe('HU-22 permisos del catálogo por HTTP', () => {
  let app: INestApplication;
  const registrarDetector = jest.fn().mockResolvedValue({ id:'00000000-0000-0000-0000-000000000001' });
  const datos = { serie:'DET-1',marca:'Blackline',modelo:'G7',fechaCalibracion:'2026-01-01',fechaVencimiento:'2027-01-01' };
  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers:[AnalisisDatosController], providers:[ ALMACENAMIENTO_FIXTURE,
        { provide:AnalisisDatosService,useValue:{ detectores:async () => [],registrarDetector } },
        { provide:AnalisisDatosAsistenteService,useValue:{} },{ provide:AnalisisDatosReporteService,useValue:{} },
        { provide:ModulosActivosService,useValue:{ activos:async (id: string) => new Set(id === 'off' ? [] : ['analisis_datos']),ocultos:async () => new Set(),rolEfectivo:async () => 'soporte_tecnico' } },
        { provide:APP_GUARD,useClass:ModuloActivoGuard },
      ],
    }).overrideGuard(JwtAuthGuard).useValue({ canActivate: () => true }).compile();
    app=modulo.createNestApplication();
    app.use((r, _res, next) => {
      r.user={sub:'qa',rolNombre:'soporte_tecnico',permisos:String(r.headers['x-qa-permiso'] ?? '').split(',')};
      r.programa={id:r.headers['x-qa-modulo'] ?? 'on',codigo:'QA'};
      next();
    });
    app.useGlobalPipes(new ValidationPipe({whitelist:true,forbidNonWhitelisted:true})); await app.init();
  });
  afterAll(async () => { await app.close(); });
  beforeEach(() => registrarDetector.mockClear());
  it('mantenimiento puede consultar con equipos:ver aunque no tenga revisión de fichas', async () => {
    await request(app.getHttpServer()).get('/monitoreo/analisis-datos/detectores').set('X-QA-Permiso','equipos:ver').expect(200);
  });
  it('crear exige equipos:crear', async () => {
    await request(app.getHttpServer()).post('/monitoreo/analisis-datos/detectores').set('X-QA-Permiso','campo:fichas_revisar').send(datos).expect(403);
    expect(registrarDetector).not.toHaveBeenCalled();
    await request(app.getHttpServer()).post('/monitoreo/analisis-datos/detectores').set('X-QA-Permiso','equipos:crear').send(datos).expect(201);
  });
  it('editar exige equipos:editar', async () => {
    const ruta='/monitoreo/analisis-datos/detectores/00000000-0000-0000-0000-000000000001';
    await request(app.getHttpServer()).put(ruta).set('X-QA-Permiso','equipos:ver').send(datos).expect(403);
    await request(app.getHttpServer()).put(ruta).set('X-QA-Permiso','equipos:editar').send(datos).expect(200);
  });
  it('el catálogo también responde 403 en espacios sin el módulo', async () => {
    await request(app.getHttpServer()).get('/monitoreo/analisis-datos/detectores').set('X-QA-Permiso','equipos:ver').set('X-QA-Modulo','off').expect(403);
  });
  it('los datos incompletos se rechazan antes de guardar', async () => {
    await request(app.getHttpServer()).post('/monitoreo/analisis-datos/detectores').set('X-QA-Permiso','equipos:crear').send({ serie:'INCOMPLETO' }).expect(400);
    expect(registrarDetector).not.toHaveBeenCalled();
  });
});
