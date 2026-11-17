import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { AusenciasEmailService } from './ausencias-email.service';

/**
 * OBS-HT16-02: producción no tiene credenciales SMTP. El aviso de ausencias
 * nunca debe lanzar, porque si lo hiciera el webhook de RRHH respondería 500
 * con la ausencia ya guardada.
 */
jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));

const sendMail = jest.fn();
(nodemailer.createTransport as jest.Mock).mockReturnValue({ sendMail });

function servicio(env: Record<string, string | undefined>) {
  const config = {
    get: (clave: string) => env[clave],
  } as unknown as ConfigService;
  return new AusenciasEmailService(config);
}

const params = {
  trabajadorNombre: 'Ana Pérez',
  tipoAusencia: 'vacaciones',
  fechaInicio: '2026-11-20',
  fechaFin: '2026-11-25',
  proyectos: [{ nombre: 'Proyecto X', mensajeAlerta: 'sin reemplazo' }],
};

const conSmtp = {
  SMTP_HOST: 'smtp.example.com',
  SMTP_USER: 'avisos@example.com',
  SMTP_PASS: 'clave-de-prueba',
  ALERT_EMAIL_TO: 'lider@example.com',
};

describe('AusenciasEmailService (OBS-HT16-02)', () => {
  beforeEach(() => sendMail.mockReset());

  it('sin SMTP_USER / SMTP_PASS no intenta enviar y devuelve false', async () => {
    const s = servicio({ ALERT_EMAIL_TO: 'lider@example.com' });
    await expect(s.enviarAlertaAusenciaRrhhSync(params)).resolves.toBe(false);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('si el envío falla devuelve false en vez de lanzar', async () => {
    sendMail.mockRejectedValue(new Error('535 Invalid login'));
    const s = servicio(conSmtp);
    await expect(s.enviarAlertaAusenciaRrhhSync(params)).resolves.toBe(false);
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  it('sin destinatarios devuelve false', async () => {
    const s = servicio({ ...conSmtp, ALERT_EMAIL_TO: undefined });
    await expect(s.enviarAlertaAusenciaRrhhSync(params)).resolves.toBe(false);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('con SMTP y destinatarios envía y devuelve true', async () => {
    sendMail.mockResolvedValue({});
    const s = servicio(conSmtp);
    await expect(s.enviarAlertaAusenciaRrhhSync(params)).resolves.toBe(true);
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'lider@example.com' }),
    );
  });
});
