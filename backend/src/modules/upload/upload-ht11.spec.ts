import {
  ExecutionContext,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { UploadDownloadService } from './upload-download.service';
import { UploadController } from './upload.controller';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MonitoristaScopeGuard } from '../auth/guards/monitorista-scope.guard';
import { permisoVigentePorHibrido } from '../../common/roles-hibridos';

import type { JwtPayload } from '../auth/jwt-payload.interface';
import type { Request, Response } from 'express';

const mockExecute = jest.fn();
jest.mock('../../db/client', () => ({
  db: { execute: (...args: unknown[]): unknown => mockExecute(...args) },
}));
jest.mock('../../common/roles-hibridos', () => ({
  ROLES_HIBRIDABLES: ['monitorista'],
  permisoVigentePorHibrido: jest.fn(),
}));
jest.mock('../auth/auth.controller', () => ({ TOKEN_COOKIE: 'sigma_token' }));

const actor = {
  sub: 'usuario',
  rolNombre: 'supervisor',
  programaId: '00000000-0000-4000-8000-000000000001',
  permisos: ['campo:fichas_ver', 'cronograma:registrar_dias'],
} as JwtPayload;
const servicio = new UploadDownloadService();
beforeEach(() => jest.clearAllMocks());

describe('HT-11: permiso vigente y entidad del programa activo', () => {
  it.each(['firmas', 'firmas-usuarios', 'firmas_monitoristas', 'sustentos'])(
    'sin permiso no consulta entidades de %s',
    async (categoria) => {
      await expect(
        servicio.autorizar(`/uploads/${categoria}/recurso.pdf`, {
          ...actor,
          permisos: [],
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(mockExecute).not.toHaveBeenCalled();
    },
  );
  it.each(['firmas', 'firmas-usuarios', 'sustentos'])(
    'otra entidad/programa se oculta también al owner: %s',
    async (categoria) => {
      mockExecute.mockResolvedValue({ rows: [] });
      await expect(
        servicio.autorizar(`/uploads/${categoria}/recurso.pdf`, {
          ...actor,
          rolNombre: 'owner',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    },
  );
  it('rechaza un owner sin programa activo', async () => {
    await expect(
      servicio.autorizar('/uploads/firmas/a.png', {
        ...actor,
        rolNombre: 'owner',
        programaId: null,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(mockExecute).not.toHaveBeenCalled();
  });
  it.each([
    '/uploads/../privado',
    '/uploads/a%2fb',
    '/uploads/a\\b',
    '/uploads/a:stream',
    '/uploads/a?b',
    '/uploads/a//b',
  ])('rechaza la ruta antes de consultar la base: %s', async (ruta) => {
    await expect(servicio.autorizar(ruta, actor)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(mockExecute).not.toHaveBeenCalled();
  });
  it('respeta el permiso del rol personalizado del tenant sin volver al rol global', async () => {
    mockExecute.mockResolvedValue({ rows: [{}] });
    await expect(
      servicio.autorizar('/uploads/firmas/a.png', {
        ...actor,
        rolNombre: 'monitorista',
        permisosTenant: true,
      }),
    ).resolves.toBeUndefined();
    expect(permisoVigentePorHibrido).not.toHaveBeenCalled();
  });
  it('un rol de tenant sin permiso no lo hereda del rol global', async () => {
    jest.mocked(permisoVigentePorHibrido).mockResolvedValue(true);
    await expect(
      servicio.autorizar('/uploads/firmas/a.png', {
        ...actor,
        rolNombre: 'monitorista',
        permisosTenant: true,
        permisos: [],
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(permisoVigentePorHibrido).not.toHaveBeenCalled();
    expect(mockExecute).not.toHaveBeenCalled();
  });
  it('continúa comprobando la suspensión de permisos del monitorista híbrido', async () => {
    jest.mocked(permisoVigentePorHibrido).mockResolvedValue(false);
    await expect(
      servicio.autorizar('/uploads/firmas/a.png', {
        ...actor,
        rolNombre: 'monitorista',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(permisoVigentePorHibrido).toHaveBeenCalled();
    expect(mockExecute).not.toHaveBeenCalled();
  });
});

describe('HT-11: guard general y descarga autenticada', () => {
  const contexto = (method: string) =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({
          method,
          path: '/uploads/firmas/a.png',
          headers: { authorization: 'Bearer prueba' },
        }),
      }),
    }) as ExecutionContext;
  const guard = () =>
    new MonitoristaScopeGuard(
      {
        verify: () => ({ ...actor, rolNombre: 'monitorista' }),
      } as unknown as JwtService,
      { get: () => 'test-only' } as unknown as ConfigService,
    );
  it.each(['GET', 'HEAD'])(
    'permite que %s llegue a la autorización de la entidad',
    (method) => {
      expect(guard().canActivate(contexto(method))).toBe(true);
    },
  );
  it.each(['POST', 'PUT', 'DELETE'])(
    'no permite %s por la excepción de descargas',
    (method) => {
      expect(() => guard().canActivate(contexto(method))).toThrow();
    },
  );
  it('el guard JWT rechaza la ausencia de usuario con 401', () => {
    const jwt = new JwtAuthGuard(new Reflector());
    expect(() => {
      jwt.handleRequest(null, null);
    }).toThrow(UnauthorizedException);
  });
  it.each(['.pdf', '.svg', '.html'])(
    'sirve %s como adjunto con caché privada y contenido aislado',
    async (extension) => {
      const leer = jest
        .fn()
        .mockResolvedValue({ buffer: Buffer.from('contenido'), extension });
      const controller = new UploadController({
        leer,
      } as unknown as UploadDownloadService);
      const res = {
        setHeader: jest.fn(),
        attachment: jest.fn(),
        type: jest.fn(),
        send: jest.fn(),
      };
      await controller.descargar(
        ['sustentos', `archivo${extension}`],
        { user: actor } as Request & { user: JwtPayload },
        res as unknown as Response,
      );
      expect(leer).toHaveBeenCalledWith(`sustentos/archivo${extension}`, actor);
      expect(res.attachment).toHaveBeenCalledWith(`archivo${extension}`);
      expect(res.setHeader).toHaveBeenCalledWith(
        'Cache-Control',
        'private, no-store',
      );
      expect(res.setHeader).toHaveBeenCalledWith(
        'Content-Security-Policy',
        "sandbox; default-src 'none'",
      );
      expect(res.send).toHaveBeenCalledWith(Buffer.from('contenido'));
    },
  );
  it('conserva la visualización de imágenes autorizadas', async () => {
    const controller = new UploadController({
      leer: jest.fn().mockResolvedValue({
        buffer: Buffer.from('imagen'),
        extension: '.png',
      }),
    } as unknown as UploadDownloadService);
    const res = {
      setHeader: jest.fn(),
      attachment: jest.fn(),
      type: jest.fn(),
      send: jest.fn(),
    };
    await controller.descargar(
      'firmas/a.png',
      { user: actor } as Request & { user: JwtPayload },
      res as unknown as Response,
    );
    expect(res.attachment).not.toHaveBeenCalled();
    expect(res.send).toHaveBeenCalled();
  });
  it('una entidad no autorizada no envía bytes', async () => {
    const controller = new UploadController({
      leer: jest.fn().mockRejectedValue(new NotFoundException()),
    } as unknown as UploadDownloadService);
    const res = { setHeader: jest.fn(), send: jest.fn() };
    await expect(
      controller.descargar(
        'firmas/a.png',
        { user: actor } as Request & { user: JwtPayload },
        res as unknown as Response,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(res.send).not.toHaveBeenCalled();
  });
});
