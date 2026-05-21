import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

export interface AlertaEmoParams {
  nombres: string;
  apellidos: string;
  dni: string;
  fechaVencimiento: string;
  estadoAptitud: string;
  dias: number;
}

export interface AlertaCalibracionParams {
  numeroSerie: string;
  nombreModelo: string | null;
  tipoEquipo: string;
  fechaVencimiento: string;
  dias: number; // positivo = días restantes, negativo = días vencido
  tipoAlerta: 'por_vencer' | 'vencida';
}

@Injectable()
export class EmailService {
  private transporter: nodemailer.Transporter;

  constructor(private readonly configService: ConfigService) {
    this.transporter = nodemailer.createTransport({
      host: this.configService.get<string>('SMTP_HOST')!,
      port: this.configService.get<number>('SMTP_PORT')!,
      secure: false,
      auth: {
        user: this.configService.get<string>('SMTP_USER')!,
        pass: this.configService.get<string>('SMTP_PASS')!,
      },
    });
  }

  async enviarAlertaEmo(params: AlertaEmoParams): Promise<void> {
    const destinatarios = this.configService.get<string>('ALERT_EMAIL_TO') ?? '';
    const from = `"SIGMA - San Martín" <${this.configService.get<string>('SMTP_USER')}>`;

    const subject = `[SIGMA] Alerta EMO: ${params.nombres} ${params.apellidos} vence en ${params.dias} días`;

    const text = [
      `El EMO del monitorista ${params.nombres} ${params.apellidos} (DNI: ${params.dni}) vence el ${params.fechaVencimiento}.`,
      `Estado de aptitud: ${params.estadoAptitud}`,
      `Días restantes: ${params.dias}`,
      `Por favor coordinar la renovación con anticipación.`,
      `— Sistema SIGMA, Proyecto San Martín`,
    ].join('\n');

    await this.transporter.sendMail({
      from,
      to: destinatarios,
      subject,
      text,
    });

    console.log(`[SIGMA:AlertaEMO] Email enviado para ${params.dni} — ${params.dias} días`);
  }

  async enviarAlertaCalibracion(params: AlertaCalibracionParams): Promise<void> {
    const destinatarios = this.configService.get<string>('ALERT_EMAIL_TO') ?? '';
    const from = `"SIGMA - San Martín" <${this.configService.get<string>('SMTP_USER')}>`;

    const esVencida = params.tipoAlerta === 'vencida';
    const diasTexto = esVencida
      ? `vencida hace ${Math.abs(params.dias)} día(s)`
      : `vence en ${params.dias} día(s)`;

    const subject = `[SIGMA] Calibración ${esVencida ? 'VENCIDA' : 'por vencer'}: ${params.numeroSerie} — ${diasTexto}`;

    const text = [
      `Equipo: ${params.tipoEquipo}${params.nombreModelo ? ` — ${params.nombreModelo}` : ''}`,
      `Número de serie: ${params.numeroSerie}`,
      `Fecha de vencimiento: ${params.fechaVencimiento}`,
      `Estado: ${esVencida ? '⛔ VENCIDA' : '⚠️ Por vencer'} (${diasTexto})`,
      '',
      esVencida
        ? 'Este equipo está BLOQUEADO para asignación hasta que se cargue un nuevo certificado.'
        : 'Coordinar recalibración antes de la fecha de vencimiento.',
      '',
      '— Sistema SIGMA, Proyecto San Martín',
    ].join('\n');

    await this.transporter.sendMail({ from, to: destinatarios, subject, text });

    console.log(`[SIGMA:AlertaCAL] Email enviado para ${params.numeroSerie} — ${diasTexto}`);
  }
}
