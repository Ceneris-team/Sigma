import { Test } from '@nestjs/testing';
import {
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import request from 'supertest';
import type { Server } from 'node:http';
import { ConfiguracionEspacioController } from '../configuracion-espacio/configuracion-espacio.controller';
import { ConfiguracionEspacioService } from '../configuracion-espacio/configuracion-espacio.service';
import { IdentidadService } from './identidad.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermisosGuard } from '../../common/guards/permisos.guard';
import {
  exigirAdministrarPrograma,
  type Actor,
} from '../../common/acceso-programa';
import { VersionesAgenteService } from '../agentes/versiones-agente.service';
import { EditorAgentesService } from '../agentes/editor-agentes.service';

describe('HU-30: API, autorización y vista previa sin escrituras', () => {
  let app: INestApplication;
  const save = jest.fn().mockResolvedValue({});
  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [ConfiguracionEspacioController],
      providers: [
        {
          provide: IdentidadService,
          useValue: {
            guardar: save,
            obtener: jest.fn().mockResolvedValue(null),
          },
        },
        {
          provide: ConfiguracionEspacioService,
          useValue: {
            programaAdministrable: (codigo: string, actor: Actor) => {
              const p = { id: codigo, nombre: codigo };
              exigirAdministrarPrograma(actor, p);
              return Promise.resolve(p);
            },
          },
        },
        { provide: VersionesAgenteService, useValue: {} },
        { provide: EditorAgentesService, useValue: {} },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate(ctx: ExecutionContext) {
          const req = ctx
            .switchToHttp()
            .getRequest<{ headers: Record<string, string>; user?: Actor }>();
          const rol = req.headers['x-qa-rol'];
          if (!rol) throw new UnauthorizedException();
          req.user = {
            sub: '11111111-1111-4111-8111-111111111111',
            rolNombre: rol,
            programaId: 'A',
          };
          return true;
        },
      })
      .overrideGuard(PermisosGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = modulo.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(() => save.mockClear());
  const path = '/configuracion-espacio/A/identidad';
  const data = {
    logo: null,
    encabezado: 'Mi organización',
    pie: 'Pie',
    primario: '#123456',
    secundario: '#654321',
  };
  it('exige sesión y rol administrador/owner', async () => {
    const api = request(app.getHttpServer() as Server);
    await api.put(path).send(data).expect(401);
    await api.put(path).set('x-qa-rol', 'monitorista').send(data).expect(403);
    await api
      .put('/configuracion-espacio/B/identidad')
      .set('x-qa-rol', 'administrador')
      .send(data)
      .expect(403);
    expect(save).not.toHaveBeenCalled();
  });
  it('solo guarda la organización autorizada y valida DTO', async () => {
    const api = request(app.getHttpServer() as Server);
    await api
      .put(path)
      .set('x-qa-rol', 'administrador')
      .send({ ...data, primario: 'red' })
      .expect(400);
    await api
      .put(path)
      .set('x-qa-rol', 'administrador')
      .send({ ...data, otroCampo: true })
      .expect(400);
    await api.put(path).set('x-qa-rol', 'administrador').send(data).expect(200);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(
      'A',
      expect.objectContaining(data),
      '11111111-1111-4111-8111-111111111111',
    );
  });
  it('previsualiza PDF y Excel con validación real sin guardar', async () => {
    const api = request(app.getHttpServer() as Server);
    await api
      .post(path + '/previsualizar/pdf')
      .set('x-qa-rol', 'administrador')
      .send(data)
      .expect(200)
      .expect('Content-Type', /pdf/);
    await api
      .post(path + '/previsualizar/xlsx')
      .set('x-qa-rol', 'administrador')
      .send(data)
      .expect(200)
      .expect('Content-Type', /spreadsheetml/);
    await api
      .post(path + '/previsualizar/pdf')
      .set('x-qa-rol', 'administrador')
      .send({ ...data, logo: 'data:image/png;base64,YmFzdXJh' })
      .expect(400);
    expect(save).not.toHaveBeenCalled();
  });
});
