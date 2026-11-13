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

/**
 * Correo de ausencias (HU-10). Antes era parte del `EmailService` de
 * `emos-sync`, que se retiró porque los EMOs son de otra plataforma; de ese
 * servicio SIGMA solo usaba este aviso.
 */
@Injectable()
export class AusenciasEmailService {
  private readonly logger = new Logger(AusenciasEmailService.name);
  private transporter: nodemailer.Transporter;
  /** Hay usuario y contraseña SMTP. Sin ellos no se intenta enviar (OBS-HT16-02). */
  private readonly configurado: boolean;

  constructor(private readonly configService: ConfigService) {
    const port =
      Number(this.configService.get<string>('SMTP_PORT') ?? 587) || 587;
    const user = this.configService.get<string>('SMTP_USER') ?? '';
    const pass = envSinComillas(this.configService.get<string>('SMTP_PASS'));

    this.transporter = nodemailer.createTransport({
      host: this.configService.get<string>('SMTP_HOST'),
      port,
      secure: false,
      requireTLS: true,
      auth: { user, pass },
    });

    this.configurado = Boolean(user && pass);
    if (!this.configurado) {
      this.logger.warn(
        'SMTP_USER / SMTP_PASS no configurados (ni en el secreto ni en el .env): los correos no se enviarán',
      );
    }
  }

  /**
   * HU-10: avisa al Líder cuando RRHH sincroniza una ausencia que afecta un
   * proyecto activo. Devuelve si el correo salió. Nunca lanza: el aviso es
   * accesorio, y si fallara, el webhook de RRHH respondería 500 con la
   * ausencia ya guardada, y un reintento de RRHH podría duplicarla
   * (OBS-HT16-02: producción no tiene credenciales SMTP).
   */
  async enviarAlertaAusenciaRrhhSync(params: {
    trabajadorNombre: string;
    tipoAusencia: string;
    fechaInicio: string;
    fechaFin: string;
    proyectos: Array<{ nombre: string; mensajeAlerta: string }>;
  }): Promise<boolean> {
    if (!this.configurado) {
      this.logger.warn(
        `[HU-10] Correo de ausencia no enviado (sin SMTP configurado): ${params.trabajadorNombre}`,
      );
      return false;
    }

    const lider = this.configService.get<string>('AUSENCIA_EMAIL_LIDER') ?? '';
    const fallback = this.configService.get<string>('ALERT_EMAIL_TO') ?? '';
    const destinatarios = [lider, fallback].filter(Boolean).join(', ');

    if (!destinatarios) {
      console.warn(
        '[SIGMA:HU-10] Sin destinatarios (AUSENCIA_EMAIL_LIDER / ALERT_EMAIL_TO)',
      );
      return false;
    }

    const tipoLabels: Record<string, string> = {
      permiso: 'Permiso personal',
      vacaciones: 'Vacaciones',
      enfermedad: 'Enfermedad',
      emergencia: 'Emergencia',
    };
    const tipoLabel = tipoLabels[params.tipoAusencia] ?? params.tipoAusencia;
    const from = `"SIGMA - San Martín" <${this.configService.get<string>('SMTP_USER')}>`;
    const subject = `[SIGMA][RRHH] Ausencia ${tipoLabel}: ${params.trabajadorNombre}`;

    const lineasProyectos = params.proyectos.map(
      (p) => `• ${p.nombre}: ${p.mensajeAlerta}`,
    );

    const text = [
      'NOTIFICACIÓN — Ausencia sincronizada desde RRHH',
      '',
      `Trabajador: ${params.trabajadorNombre}`,
      `Tipo de ausencia: ${tipoLabel}`,
      `Fechas: ${params.fechaInicio} al ${params.fechaFin}`,
      '',
      'Proyectos activos afectados:',
      ...lineasProyectos,
      '',
      'Revise la programación y tome acción de inmediato.',
      '— Sistema SIGMA, Módulo de Personal (HU-10)',
    ].join('\n');

    try {
      await this.transporter.sendMail({
        from,
        to: destinatarios,
        subject,
        text,
      });
    } catch (err) {
      this.logger.error(
        `[HU-10] No se pudo enviar el correo de ausencia de ${params.trabajadorNombre}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return false;
    }
    console.log(
      `[SIGMA:HU-10] Email ausencia RRHH enviado para ${params.trabajadorNombre}`,
    );
    return true;
  }
}
