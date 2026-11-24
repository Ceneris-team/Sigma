import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { PushNotificationService } from '../push-notifications/push-notifications.service';
import type { EstadoEnvio } from '../../db/schema/notificaciones-tipos';

export type ResultadoEnvio = {
  estado: Extract<EstadoEnvio, 'aceptado' | 'rebotado' | 'error' | 'omitido'>;
  detalle?: string;
  rebote?: boolean;
};

@Injectable()
export class CanalesNotificacionService {
  private readonly smtp: nodemailer.Transporter | null;
  private readonly remitente: string;

  constructor(
    config: ConfigService,
    private readonly push: PushNotificationService,
  ) {
    const host = config.get<string>('SMTP_HOST');
    const user = config.get<string>('SMTP_USER') ?? '';
    const pass = config
      .get<string>('SMTP_PASS')
      ?.trim()
      .replace(/^(['"])(.*)\1$/, '$2');
    const port = Number(config.get<string>('SMTP_PORT')) || 587;
    this.remitente = user;
    this.smtp =
      host && user && pass
        ? nodemailer.createTransport({
            host,
            port,
            secure: port === 465,
            requireTLS: true,
            auth: { user, pass },
            connectionTimeout: 15_000,
            greetingTimeout: 15_000,
            socketTimeout: 30_000,
          })
        : null;
  }

  async correo(
    id: string,
    email: string,
    titulo: string,
    mensaje: string,
  ): Promise<ResultadoEnvio> {
    if (!this.smtp)
      return { estado: 'omitido', detalle: 'smtp_sin_configurar' };
    try {
      const info = await this.smtp.sendMail({
        from: { name: 'SIGMA', address: this.remitente },
        to: { name: '', address: email },
        subject: titulo,
        text: mensaje,
        messageId: `<sigma-notificacion.${id}@${this.remitente.split('@').at(-1)}>`,
        headers: { 'X-Sigma-Notificacion': id },
      });
      return info.accepted?.length
        ? { estado: 'aceptado' }
        : {
            estado: 'rebotado',
            detalle: 'smtp_destinatario_rechazado',
            rebote: true,
          };
    } catch (err) {
      const causa = err as { command?: string; responseCode?: number };
      if (causa.command === 'RCPT TO' && (causa.responseCode ?? 0) >= 500) {
        return {
          estado: 'rebotado',
          detalle: 'smtp_destinatario_rechazado',
          rebote: true,
        };
      }
      return { estado: 'error', detalle: 'smtp_error' };
    }
  }

  async movil(
    usuarioId: string,
    titulo: string,
    mensaje: string,
    fichaId?: string,
  ): Promise<ResultadoEnvio> {
    const resultado = await this.push.enviarConResultado(usuarioId, {
      title: titulo,
      body: mensaje,
      data: fichaId ? { fichaId } : undefined,
    });
    if (!resultado.activo)
      return { estado: 'omitido', detalle: 'fcm_sin_configurar' };
    const { enviados, errores, rebotes } = resultado;
    if (!enviados && !errores && !rebotes)
      return { estado: 'omitido', detalle: 'sin_dispositivos' };
    return {
      estado: enviados ? 'aceptado' : rebotes ? 'rebotado' : 'error',
      detalle: `Aceptados: ${enviados}. Rechazados: ${rebotes}. Errores: ${errores}.`,
      rebote: rebotes > 0,
    };
  }
}
