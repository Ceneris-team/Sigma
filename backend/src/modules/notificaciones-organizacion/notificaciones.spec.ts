import { Controller, ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import * as nodemailer from 'nodemailer';
import {
  reglaInicial,
  renderizarPlantilla,
} from '../../db/schema/notificaciones-tipos';
import { CanalesNotificacionService } from './canales-notificacion.service';
import {
  ClaveNotificaciones,
  IntegracionNotificacionesGuard,
} from './notificaciones-integracion.guard';
import { PreferenciaDto, ReglaDto } from './notificaciones.dto';

jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));

@Controller('integracion-qa')
class Receptores {
  @ClaveNotificaciones('NOTIFICACIONES_EMO_SECRET') emo(this: void) {}
  @ClaveNotificaciones('NOTIFICACIONES_REBOTE_SECRET') rebote(this: void) {}
}
const claveEmo = 'emo-qa-123456789012345678901234567890123456';
const claveRebote = 'rebote-qa-12345678901234567890123456789012';
const contexto = (metodo: () => void, authorization?: string) =>
  ({
    getHandler: () => metodo,
    getClass: () => Receptores,
    switchToHttp: () => ({
      getRequest: () => ({ headers: { authorization } }),
    }),
  }) as unknown as ExecutionContext;

describe('SIG-654: plantillas por organización y validación de configuración', () => {
  it('cada regla inicial es independiente, incluido el texto de cada canal', () => {
    const a = reglaInicial('emo'),
      b = reglaInicial('emo');
    a.plantillas.correo.titulo = 'Solo A';
    a.canales.push('correo');
    expect(b.plantillas.correo.titulo).not.toBe('Solo A');
    expect(b.canales).toEqual([]);
    expect(a.plantillas.push.titulo).not.toBe('Solo A');
  });

  it('renderiza datos de la organización una vez y elimina saltos de línea del asunto', () => {
    const r = renderizarPlantilla(
      {
        titulo: '{{organizacion}}: {{referencia}}',
        mensaje: 'Vence {{fecha}} en {{organizacion}}',
      },
      {
        organizacion: 'Cliente A',
        referencia: '{{organizacion}}\r\nEquipo',
        fecha: '2026-12-01',
      },
    );
    expect(r.titulo).toBe('Cliente A: {{organizacion}} Equipo');
    expect(r.mensaje).toBe('Vence 2026-12-01 en Cliente A');
  });

  it.each([
    { canales: ['sms'] },
    { canales: ['correo', 'correo'] },
    { destinatarios: ['otro-tenant-sin-uuid'] },
    { plantillas: null },
    {
      plantillas: {
        correo: { titulo: 'Asunto\r\nBcc: extraño', mensaje: 'Aviso' },
        push: { titulo: 'Aviso', mensaje: 'Texto' },
      },
    },
  ])('rechaza configuración inválida %j', (cambio) => {
    const dto = plainToInstance(ReglaDto, {
      ...reglaInicial('emo'),
      ...cambio,
    });
    expect(validateSync(dto)).not.toHaveLength(0);
  });
});

describe('SIG-655: preferencias individuales', () => {
  it('permite desactivar todos los canales y rechaza null, duplicados o canales desconocidos', () => {
    expect(
      validateSync(plainToInstance(PreferenciaDto, { canales: [] })),
    ).toHaveLength(0);
    for (const canales of [null, ['sms'], ['push', 'push']]) {
      expect(
        validateSync(plainToInstance(PreferenciaDto, { canales })),
      ).not.toHaveLength(0);
    }
  });
});

describe('SIG-656: autenticación de los eventos externos', () => {
  const guard = new IntegracionNotificacionesGuard(
    new ConfigService({
      NOTIFICACIONES_EMO_SECRET: claveEmo,
      NOTIFICACIONES_REBOTE_SECRET: claveRebote,
    }),
    new Reflector(),
  );

  it('las claves de EMO y rebotes no son intercambiables', () => {
    expect(
      guard.canActivate(
        contexto(Receptores.prototype.emo, 'Bearer ' + claveEmo),
      ),
    ).toBe(true);
    expect(
      guard.canActivate(
        contexto(Receptores.prototype.rebote, 'Bearer ' + claveRebote),
      ),
    ).toBe(true);
    expect(() =>
      guard.canActivate(
        contexto(Receptores.prototype.emo, 'Bearer ' + claveRebote),
      ),
    ).toThrow();
    expect(() =>
      guard.canActivate(
        contexto(Receptores.prototype.rebote, 'Bearer ' + claveEmo),
      ),
    ).toThrow();
  });

  it('sin credencial o con una clave no configurada falla cerrado', () => {
    expect(() =>
      guard.canActivate(contexto(Receptores.prototype.emo)),
    ).toThrow();
    expect(() =>
      guard.canActivate(
        contexto(Receptores.prototype.emo, 'Basic ' + claveEmo),
      ),
    ).toThrow();
    const sinClave = new IntegracionNotificacionesGuard(
      new ConfigService({}),
      new Reflector(),
    );
    expect(() =>
      sinClave.canActivate(
        contexto(Receptores.prototype.emo, 'Bearer ' + claveEmo),
      ),
    ).toThrow();
  });
});

describe('SIG-656: resultados SMTP y push sin envíos reales', () => {
  const sendMail = jest.fn();
  const enviarConResultado = jest.fn();
  function canales(configurar = true) {
    jest
      .mocked(nodemailer.createTransport)
      .mockReturnValue({ sendMail } as never);
    // ConfigService.get consulta process.env antes que estos valores: con SMTP_* en el
    // entorno (el .env local o un CI con secretos) la prueba dejaría de ser determinista (OBS-83).
    const valores: Record<string, string> = configurar
      ? {
          SMTP_HOST: 'smtp.qa.invalid',
          SMTP_USER: 'qa@sigma.test',
          SMTP_PASS: 'solo-qa',
        }
      : {};
    return new CanalesNotificacionService(
      { get: (clave: string) => valores[clave] } as unknown as ConfigService,
      { enviarConResultado } as never,
    );
  }
  beforeEach(() => jest.clearAllMocks());

  it('registra aceptación del proveedor y un identificador correlacionable con rebotes', async () => {
    sendMail.mockResolvedValue({ accepted: ['destino@sigma.test'] });
    expect(
      await canales().correo(
        'envio-qa',
        'destino@sigma.test',
        'Aviso',
        'Texto',
      ),
    ).toEqual({ estado: 'aceptado' });
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        headers: { 'X-Sigma-Notificacion': 'envio-qa' },
        messageId: '<sigma-notificacion.envio-qa@sigma.test>',
      }),
    );
  });

  it.each([
    { accepted: [] },
    { error: { command: 'RCPT TO', responseCode: 550 } },
  ])('clasifica un rechazo de destinatario como rebote', async (r) => {
    if ('error' in r) sendMail.mockRejectedValue(r.error);
    else sendMail.mockResolvedValue(r);
    expect(
      await canales().correo('id', 'destino@sigma.test', 'Aviso', 'Texto'),
    ).toMatchObject({
      estado: 'rebotado',
      rebote: true,
    });
  });

  it('distingue un error de transporte de un rebote y omite si falta configurar SMTP', async () => {
    sendMail.mockRejectedValue(new Error('Transporte no disponible'));
    expect(
      await canales().correo('id', 'destino@sigma.test', 'Aviso', 'Texto'),
    ).toMatchObject({ estado: 'error' });
    sendMail.mockClear();
    expect(
      await canales(false).correo('id', 'destino@sigma.test', 'Aviso', 'Texto'),
    ).toMatchObject({ estado: 'omitido' });
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('conserva evidencia de rechazos parciales push y distingue falta de dispositivos', async () => {
    enviarConResultado.mockResolvedValue({
      activo: true,
      enviados: 1,
      errores: 0,
      rebotes: 1,
    });
    expect(await canales().movil('usuario', 'Aviso', 'Texto')).toMatchObject({
      estado: 'aceptado',
      rebote: true,
    });
    enviarConResultado.mockResolvedValue({
      activo: true,
      enviados: 0,
      errores: 0,
      rebotes: 0,
    });
    expect(await canales().movil('usuario', 'Aviso', 'Texto')).toMatchObject({
      estado: 'omitido',
      detalle: 'sin_dispositivos',
    });
  });
});
