import { ALMACENAMIENTO_FIXTURE } from '../../../test/almacenamiento-fixture';
import {
  INestApplication,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { Server } from 'node:http';
import { AnalisisDatosController } from './analisis-datos.controller';
import { AnalisisDatosService } from './analisis-datos.service';
import { AnalisisDatosAsistenteService } from './asistente/analisis-datos-asistente.service';
import { AnalisisDatosReporteService } from './reporte/analisis-datos-reporte.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuloActivoGuard } from '../../common/guards/modulo-activo.guard';
import { ModulosActivosService } from '../configuracion-espacio/modulos-activos.service';

describe('SS-21 / DEF-47: resolución por HTTP dentro del módulo de gases', () => {
  let app: INestApplication;
  const id = '11111111-1111-4111-8111-111111111111';
  const actor = '22222222-2222-4222-8222-222222222222';
  const resolver = jest.fn().mockResolvedValue({ id, activo: false });
  const ruta = `/monitoreo/analisis-datos/detectores-inventario/${id}/desactivar-duplicado`;
  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [AnalisisDatosController],
      providers: [ ALMACENAMIENTO_FIXTURE,
        {
          provide: AnalisisDatosService,
          useValue: { desactivarDetectorDuplicado: resolver },
        },
        { provide: AnalisisDatosAsistenteService, useValue: {} },
        { provide: AnalisisDatosReporteService, useValue: {} },
        {
          provide: ModulosActivosService,
          useValue: {
            activos: (id: string) =>
              Promise.resolve(new Set(id === 'off' ? [] : ['analisis_datos'])),
            ocultos: () => Promise.resolve(new Set()),
            rolEfectivo: () => Promise.resolve('supervisor'),
          },
        },
        { provide: APP_GUARD, useClass: ModuloActivoGuard },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (contexto: ExecutionContext) => {
          if (!contexto.switchToHttp().getRequest<{ user?: unknown }>().user)
            throw new UnauthorizedException();
          return true;
        },
      })
      .compile();
    app = modulo.createNestApplication();
    app.use(
      (
        r: {
          headers: Record<string, string | string[] | undefined>;
          user?: unknown;
          programa?: unknown;
        },
        _res: unknown,
        next: () => void,
      ) => {
        if (r.headers['x-prueba-permiso'])
          r.user = {
            sub: actor,
            rolNombre: 'supervisor',
            permisos: String(r.headers['x-prueba-permiso']).split(','),
          };
        r.programa = {
          id: r.headers['x-prueba-modulo'] ?? 'on',
          codigo: 'SS21',
        };
        next();
      },
    );
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(() => resolver.mockClear());
  it('sin autenticación responde 401 y no modifica equipos', async () => {
    await request(app.getHttpServer() as Server)
      .put(ruta)
      .expect(401);
    expect(resolver).not.toHaveBeenCalled();
  });
  it('consultar/importar no permite desactivar: responde 403', async () => {
    await request(app.getHttpServer() as Server)
      .put(ruta)
      .set('X-Prueba-Permiso', 'campo:fichas_revisar,equipos:ver')
      .expect(403);
    expect(resolver).not.toHaveBeenCalled();
  });
  it('editar equipos permite resolver con solo Análisis de gases activo', async () => {
    await request(app.getHttpServer() as Server)
      .put(ruta)
      .set('X-Prueba-Permiso', 'equipos:editar')
      .expect(200);
    expect(resolver).toHaveBeenCalledWith(id, actor);
  });
  it('sin módulo de gases responde 403', async () => {
    await request(app.getHttpServer() as Server)
      .put(ruta)
      .set('X-Prueba-Permiso', 'equipos:editar')
      .set('X-Prueba-Modulo', 'off')
      .expect(403);
    expect(resolver).not.toHaveBeenCalled();
  });
  it('un identificador inválido responde 400 antes de modificar', async () => {
    await request(app.getHttpServer() as Server)
      .put(ruta.replace(id, 'invalido'))
      .set('X-Prueba-Permiso', 'equipos:editar')
      .expect(400);
    expect(resolver).not.toHaveBeenCalled();
  });
});
