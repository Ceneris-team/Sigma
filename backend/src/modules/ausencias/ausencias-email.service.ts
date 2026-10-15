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

    if (!user || !pass) {
      this.logger.warn(
        'SMTP_USER / SMTP_PASS no configurados en backend/.env — los correos no se enviarán',
      );
    }
  }

  // HU-10 — notificación al Líder cuando RRHH sincroniza ausencia con proyecto activo
  async enviarAlertaAusenciaRrhhSync(params: {
    trabajadorNombre: string;
    tipoAusencia: string;
    fechaInicio: string;
    fechaFin: string;
    proyectos: Array<{ nombre: string; mensajeAlerta: string }>;
  }): Promise<void> {
    const lider = this.configService.get<string>('AUSENCIA_EMAIL_LIDER') ?? '';
    const fallback = this.configService.get<string>('ALERT_EMAIL_TO') ?? '';
    const destinatarios = [lider, fallback].filter(Boolean).join(', ');

    if (!destinatarios) {
      console.warn(
        '[SIGMA:HU-10] Sin destinatarios (AUSENCIA_EMAIL_LIDER / ALERT_EMAIL_TO)',
      );
      return;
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

    await this.transporter.sendMail({ from, to: destinatarios, subject, text });
    console.log(
      `[SIGMA:HU-10] Email ausencia RRHH enviado para ${params.trabajadorNombre}`,
    );
  }
}
