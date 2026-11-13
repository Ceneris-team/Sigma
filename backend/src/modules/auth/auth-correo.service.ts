import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

function envSinComillas(value: string | undefined): string {
  if (!value) return '';
  const t = value.trim();
  if (
    (t.startsWith('"') && t.endsWith('"')) ||
    (t.startsWith("'") && t.endsWith("'"))
  ) {
    return t.slice(1, -1);
  }
  return t;
}

function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Correos de la cuenta (HU-19): enlace para restablecer la contraseña y aviso
 * de que se cambió. Usa la misma cuenta SMTP que el resto de avisos
 * (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS).
 *
 * El enlace se arma con APP_URL, la dirección pública del frontend. NUNCA con
 * el Host u Origin de la petición: los manda el cliente, y con ellos un
 * atacante haría que el correo legítimo llevara el token a su propio dominio.
 *
 * Fuera de producción, si no hay SMTP configurado, el enlace se escribe en el
 * log del backend para poder probar el flujo en local.
 */
@Injectable()
export class AuthCorreoService {
  private readonly logger = new Logger(AuthCorreoService.name);
  private readonly transporter: nodemailer.Transporter | null;
  private readonly remitente: string;

  constructor(private readonly config: ConfigService) {
    const user = this.config.get<string>('SMTP_USER') ?? '';
    const pass = envSinComillas(this.config.get<string>('SMTP_PASS'));
    const host = this.config.get<string>('SMTP_HOST');
    this.remitente = `"SIGMA" <${user}>`;
    this.transporter =
      host && user && pass
        ? nodemailer.createTransport({
            host,
            port: Number(this.config.get<string>('SMTP_PORT') ?? 587) || 587,
            secure: false,
            requireTLS: true,
            auth: { user, pass },
          })
        : null;
  }

  private esProduccion(): boolean {
    return process.env.NODE_ENV === 'production';
  }

  /** Dirección pública del frontend, sin barra final. */
  urlApp(): string | null {
    const configurada = this.config.get<string>('APP_URL')?.trim();
    if (configurada) return configurada.replace(/\/+$/, '');
    return this.esProduccion() ? null : 'http://localhost:3000';
  }

  async enviarInvitacion(params: {
    email: string;
    organizacion: string;
    /** Etiqueta legible del rol asignado (roles.etiqueta), p. ej. «Gabinete». */
    rol: string;
    token: string;
  }): Promise<void> {
    const base = this.urlApp();
    if (!base || !this.transporter) {
      throw new Error(
        'APP_URL o SMTP sin configurar para el envío de invitaciones.',
      );
    }

    // El fragmento queda en el navegador y no viaja en la petición HTTP.
    const enlace = `${base}/login/aceptar-invitacion#token=${encodeURIComponent(params.token)}`;
    await this.transporter.sendMail({
      from: this.remitente,
      to: params.email,
      subject: 'SIGMA — Invitación a una organización',
      text: [
        `Te invitaron a unirte a ${params.organizacion} en SIGMA.`,
        `Rol asignado: ${params.rol}.`,
        '',
        'Abre este enlace para aceptar. Vence en 72 horas y solo se puede usar una vez.',
        '',
        enlace,
      ].join('\n'),
    });
  }

  async enviarEnlaceRecuperacion(params: {
    email: string;
    nombres: string;
    token: string;
    minutos: number;
  }): Promise<void> {
    const base = this.urlApp();
    if (!base) {
      this.logger.error(
        'APP_URL no está configurada: no se puede armar el enlace de recuperación.',
      );
      return;
    }
    const enlace = `${base}/login/restablecer?token=${encodeURIComponent(params.token)}`;

    if (!this.transporter) {
      if (this.esProduccion()) {
        this.logger.error(
          'SMTP sin configurar: no se envió el enlace de recuperación.',
        );
      } else {
        this.logger.warn(
          `[HU-19, solo desarrollo] SMTP sin configurar. Enlace para ${params.email}: ${enlace}`,
        );
      }
      return;
    }

    const nombre = escaparHtml(params.nombres);
    await this.transporter.sendMail({
      from: this.remitente,
      to: params.email,
      subject: 'SIGMA — Restablecer tu contraseña',
      text: [
        `Hola ${params.nombres}:`,
        '',
        'Recibimos una solicitud para restablecer la contraseña de tu cuenta de SIGMA.',
        `Abre este enlace para elegir una nueva (vence en ${params.minutos} minutos y solo sirve una vez):`,
        '',
        enlace,
        '',
        'Si no fuiste tú, ignora este correo: tu contraseña no cambiará.',
        'Al restablecerla se cerrarán todas tus sesiones abiertas.',
      ].join('\n'),
      html: `
        <p>Hola ${nombre}:</p>
        <p>Recibimos una solicitud para restablecer la contraseña de tu cuenta de SIGMA.</p>
        <p><a href="${escaparHtml(enlace)}">Elegir una contraseña nueva</a></p>
        <p>El enlace vence en ${params.minutos} minutos y solo sirve una vez.</p>
        <p>Si no fuiste tú, ignora este correo: tu contraseña no cambiará.
        Al restablecerla se cerrarán todas tus sesiones abiertas.</p>`,
    });
  }

  async enviarAvisoContrasenaCambiada(params: {
    email: string;
    nombres: string;
  }): Promise<void> {
    if (!this.transporter) return;
    await this.transporter.sendMail({
      from: this.remitente,
      to: params.email,
      subject: 'SIGMA — Tu contraseña se cambió',
      text: [
        `Hola ${params.nombres}:`,
        '',
        'La contraseña de tu cuenta de SIGMA se acaba de restablecer y se cerraron todas tus sesiones.',
        'Si no fuiste tú, avisa de inmediato al administrador de tu proyecto.',
      ].join('\n'),
    });
  }
}
