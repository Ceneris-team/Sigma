import { ALMACENAMIENTO_FIXTURE } from '../../../test/almacenamiento-fixture';
import {
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ActualizarEspacioDto } from '../configuracion-espacio/dto/actualizar-espacio.dto';
import { AnalisisDatosController } from './analisis-datos.controller';
import { AnalisisDatosService } from './analisis-datos.service';
import { AnalisisDatosAsistenteService } from './asistente/analisis-datos-asistente.service';
import { AnalisisDatosReporteService } from './reporte/analisis-datos-reporte.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  PERMISOS_BASE,
  PERMISOS_DE_MIGRACIONES,
  permisosDeRol,
} from '../../db/rbac-catalogo';

/** SIG-29, HU-05-T02: rutas y PermisosGuard reales; almacenamiento sustituido. */
describe('CP-035 · configuración de gases por HTTP', () => {
  it('el interruptor de IA acepta booleanos y rechaza null o texto', async () => {
    for (const valor of [true, false]) {
      expect(await validate(plainToInstance(ActualizarEspacioDto, { iaHabilitada: valor }))).toHaveLength(0);
    }
    for (const valor of [null, 'true', 1]) {
      expect(await validate(plainToInstance(ActualizarEspacioDto, { iaHabilitada: valor }))).not.toHaveLength(0);
    }
  });
  let app: INestApplication;
  const service = {
    guardarUmbral: jest.fn().mockResolvedValue({ gas: 'H2S' }),
    guardarJustificacion: jest.fn().mockImplementation(async (dto) => dto),
    guardarJustificacionAlarma: jest
      .fn()
      .mockImplementation(async (dto) => dto),
    historialUmbral: jest.fn().mockResolvedValue([]),
  };
  const asistente = {
    analizar: jest.fn().mockResolvedValue({ motor: 'reglas' }),
    conversar: jest.fn().mockResolvedValue({ motor: 'reglas' }),
  };
  const rutas = [
    {
      ruta: 'umbrales/H2S',
      metodo: 'guardarUmbral',
      cuerpo: { umbralCambio: 1, twa: 5 },
    },
    {
      ruta: 'justificaciones',
      metodo: 'guardarJustificacion',
      cuerpo: {
        equipo: 'CP-035',
        gas: 'H2S',
        hora: '2026-10-15T08:00:00',
        texto: 'Ventilación',
      },
    },
    {
      ruta: 'alarmas/justificaciones',
      metodo: 'guardarJustificacionAlarma',
      cuerpo: {
        equipo: 'CP-035',
        gas: 'H2S',
        nivel: 'alta',
        sentido: 'sobre',
        inicio: '2026-10-15T08:00:00',
        texto: 'Ventilación',
      },
    },
  ] as const;
  const base = '/monitoreo/analisis-datos/';

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AnalisisDatosController],
      providers: [ ALMACENAMIENTO_FIXTURE,
        { provide: AnalisisDatosService, useValue: service },
        { provide: AnalisisDatosAsistenteService, useValue: asistente },
        { provide: AnalisisDatosReporteService, useValue: {} },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate(context: ExecutionContext) {
          const req = context.switchToHttp().getRequest();
          if (!req.headers['x-permisos']) throw new UnauthorizedException();
          req.user = {
            sub: 'cp-035',
            rolNombre: 'supervisor',
            permisos: req.headers['x-permisos'].split(','),
          };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });
  beforeEach(() => jest.clearAllMocks());
  afterAll(async () => {
    if (app) await app.close();
  });

  for (const { ruta, metodo, cuerpo } of rutas) {
    it(`${ruta}: consulta sola recibe 403 y no escribe`, async () => {
      await request(app.getHttpServer())
        .put(base + ruta)
        .set('x-permisos', 'campo:fichas_revisar')
        .send(cuerpo)
        .expect(403);
      expect(service[metodo]).not.toHaveBeenCalled();
    });
    it(`${ruta}: el permiso anterior no sustituye a gases_configurar`, async () => {
      await request(app.getHttpServer())
        .put(base + ruta)
        .set('x-permisos', 'campo:fichas_revisar,campo:umbrales_editar')
        .send(cuerpo)
        .expect(403);
      expect(service[metodo]).not.toHaveBeenCalled();
    });
    it(`${ruta}: gases_configurar permite guardar conservando el contrato`, async () => {
      await request(app.getHttpServer())
        .put(base + ruta)
        .set('x-permisos', 'campo:gases_configurar')
        .send(cuerpo)
        .expect(200);
      expect(service[metodo]).toHaveBeenCalledTimes(1);
      expect(service[metodo].mock.calls[0][0]).toEqual(
        metodo === 'guardarUmbral' ? 'H2S' : cuerpo,
      );
      expect(
        service[metodo].mock.calls[0][metodo === 'guardarUmbral' ? 2 : 1],
      ).toBe('cp-035');
      if (metodo === 'guardarUmbral') {
        expect(service[metodo].mock.calls[0][1]).toEqual(
          expect.objectContaining(cuerpo),
        );
        expect(service[metodo].mock.calls[0][3]).toEqual(expect.any(String));
      }
    });
    if (metodo !== 'guardarUmbral') {
      it(`${ruta}: borrar con texto vacío también exige configuración`, async () => {
        await request(app.getHttpServer())
          .put(base + ruta)
          .set('x-permisos', 'campo:fichas_revisar')
          .send({ ...cuerpo, texto: '' })
          .expect(403);
        expect(service[metodo]).not.toHaveBeenCalled();
        await request(app.getHttpServer())
          .put(base + ruta)
          .set('x-permisos', 'campo:gases_configurar')
          .send({ ...cuerpo, texto: '' })
          .expect(200);
        expect(service[metodo]).toHaveBeenCalledTimes(1);
      });
    }
  }
  it.each(['limiteInferior', 'limiteSuperior', 'evacuacion', 'holgura', 'stel', 'twa'])(
    'HU-03 / DEF-HU03-01: PUT rechaza %s negativo con 400 antes de escribir',
    async (campo) => {
      await request(app.getHttpServer())
        .put(base + 'umbrales/H2S')
        .set('x-permisos', 'campo:gases_configurar')
        .send({ umbralCambio: 1, [campo]: -1 })
        .expect(400);
      expect(service.guardarUmbral).not.toHaveBeenCalled();
    },
  );
  it('el historial sigue accesible con permiso de consulta', async () => {
    await request(app.getHttpServer())
      .get(base + 'umbrales/H2S/historial')
      .set('x-permisos', 'campo:fichas_revisar')
      .expect(200, []);
  });
  it('el chat rechaza a quien carece de fichas_revisar', async () => {
    await request(app.getHttpServer())
      .post(base + 'asistente/chat')
      .set('x-permisos', 'campo:gases_configurar')
      .send({ equipo: 'QA-1', mensajes: [{ rol: 'usuario', texto: '¿Pico?' }] })
      .expect(403);
    expect(asistente.conversar).not.toHaveBeenCalled();
  });
  it('el chat entrega al servicio el usuario autenticado para recortar el contexto', async () => {
    await request(app.getHttpServer())
      .post(base + 'asistente/chat')
      .set('x-permisos', 'campo:fichas_revisar')
      .send({ equipo: 'QA-1', mensajes: [{ rol: 'usuario', texto: '¿Pico?' }] })
      .expect(200);
    expect(asistente.conversar).toHaveBeenCalledWith(
      expect.objectContaining({ equipo: 'QA-1' }),
      [{ rol: 'usuario', texto: '¿Pico?' }],
      expect.objectContaining({ rolNombre: 'supervisor', permisos: ['campo:fichas_revisar'] }),
    );
  });
  it('el RBAC base incluye configuración y la asigna a administrador y líder', () => {
    expect(PERMISOS_BASE).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          modulo: 'campo',
          accion: 'gases_configurar',
        }),
      ]),
    );
    expect(
      PERMISOS_DE_MIGRACIONES.find((p) => p.accion === 'gases_configurar')
        ?.roles,
    ).toEqual(['administrador', 'lider_proyecto']);
    const configurar = { modulo: 'campo', accion: 'gases_configurar' };
    expect(permisosDeRol('administrador')).toContainEqual(configurar);
    expect(permisosDeRol('lider_proyecto')).toContainEqual(configurar);
    for (const rol of [
      'gabinete',
      'supervisor',
      'monitorista',
      'solo_lectura',
    ]) {
      expect(permisosDeRol(rol)).not.toContainEqual(configurar);
    }
  });
});
