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

  /** HU-45 — notificación de alta prioridad por ausencia inesperada */
  async enviarAlertaAusenciaUrgente(params: {
    trabajadorNombre: string;
    tipoAusencia: string;
    fechaInicio: string;
    fechaFin: string;
    proyectos: Array<{
      nombre: string;
      puntosPendientes: number;
      fechaFinProyectada: string | null;
      horasRetraso: number;
    }>;
  }): Promise<void> {
    const lider = this.configService.get<string>('AUSENCIA_EMAIL_LIDER') ?? '';
    const soporte = this.configService.get<string>('AUSENCIA_EMAIL_SOPORTE') ?? '';
    const rrhh = this.configService.get<string>('AUSENCIA_EMAIL_RRHH') ?? '';
    const fallback = this.configService.get<string>('ALERT_EMAIL_TO') ?? '';

    const destinatarios = [lider, soporte, rrhh, fallback]
      .filter(Boolean)
      .join(', ');

    if (!destinatarios) {
      console.warn('[SIGMA:HU-45] Sin destinatarios de email configurados (AUSENCIA_EMAIL_* / ALERT_EMAIL_TO)');
      return;
    }

    const tipoLabel = params.tipoAusencia === 'emergencia' ? 'Emergencia' : 'Enfermedad';
    const from = `"SIGMA - San Martín" <${this.configService.get<string>('SMTP_USER')}>`;
    const subject = `[SIGMA][URGENTE] Ausencia ${tipoLabel}: ${params.trabajadorNombre}`;

    const lineasProyectos = params.proyectos.length
      ? params.proyectos.map(
          (p) =>
            `• ${p.nombre}: ${p.puntosPendientes} pts pendientes. Fin proyectado: ${p.fechaFinProyectada ?? '—'} (+${p.horasRetraso}h est.)`,
        )
      : ['• Sin proyectos activos asignados en el rango de fechas.'];

    const text = [
      'ALERTA OPERATIVA — Ausencia inesperada registrada',
      '',
      `Trabajador: ${params.trabajadorNombre}`,
      `Tipo: ${tipoLabel}`,
      `Fechas afectadas: ${params.fechaInicio} al ${params.fechaFin}`,
      '',
      'Proyectos afectados:',
      ...lineasProyectos,
      '',
      'Acción requerida: evaluar reemplazo y comunicar al cliente si aplica.',
      '— Sistema SIGMA, Módulo de Emergencias (HU-45)',
    ].join('\n');

    await this.transporter.sendMail({
      from,
      to: destinatarios,
      subject,
      text,
      priority: 'high',
    });

    console.log(`[SIGMA:HU-45] Email ausencia urgente enviado para ${params.trabajadorNombre}`);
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

  /** HU-46 — notificar al trabajador que su solicitud fue rechazada */
  async enviarNotificacionRechazo(params: {
    destinatarioEmail: string;
    trabajadorNombre: string;
    tipoAusencia: string;
    fechaInicio: string;
    fechaFin: string;
    motivoRechazo: string;
    rechazadoPor: string;
  }): Promise<void> {
    const from = `"SIGMA - San Martín" <${this.configService.get<string>('SMTP_USER')}>`;
    const subject = `[SIGMA] Solicitud rechazada: ${params.tipoAusencia} de ${params.trabajadorNombre}`;

    const text = [
      `Hola ${params.trabajadorNombre},`,
      '',
      `Tu solicitud de ${params.tipoAusencia} ha sido rechazada.`,
      '',
      `Fechas solicitadas: ${params.fechaInicio} al ${params.fechaFin}`,
      `Rechazado por: ${params.rechazadoPor}`,
      '',
      `Motivo del rechazo:`,
      params.motivoRechazo,
      '',
      'Si consideras que esto es un error, comunícate con tu Líder de Proyecto o RRHH.',
      '— Sistema SIGMA, Proyecto San Martín',
    ].join('\n');

    await this.transporter.sendMail({ from, to: params.destinatarioEmail, subject, text });
    console.log(`[SIGMA:HU-46] Email de rechazo enviado a ${params.destinatarioEmail}`);
  }

  /** HU-46 — notificar a RRHH que hay una solicitud pendiente de aprobación */
  async enviarNotificacionPendienteRrhh(params: {
    trabajadorNombre: string;
    tipoAusencia: string;
    fechaInicio: string;
    fechaFin: string;
    motivo: string | null;
    validadoPor: string;
  }): Promise<void> {
    const rrhh = this.configService.get<string>('AUSENCIA_EMAIL_RRHH') ?? '';
    const fallback = this.configService.get<string>('ALERT_EMAIL_TO') ?? '';
    const destinatarios = [rrhh, fallback].filter(Boolean).join(', ');

    if (!destinatarios) {
      console.warn('[SIGMA:HU-46] Sin destinatarios RRHH configurados');
      return;
    }

    const from = `"SIGMA - San Martín" <${this.configService.get<string>('SMTP_USER')}>`;
    const subject = `[SIGMA] Solicitud pendiente de aprobación RRHH: ${params.tipoAusencia} — ${params.trabajadorNombre}`;

    const text = [
      'Nueva solicitud de ausencia validada por el Líder de Proyecto.',
      '',
      `Trabajador: ${params.trabajadorNombre}`,
      `Tipo: ${params.tipoAusencia}`,
      `Fechas: ${params.fechaInicio} al ${params.fechaFin}`,
      `Motivo: ${params.motivo ?? '—'}`,
      `Validado técnico por: ${params.validadoPor}`,
      '',
      'Acción requerida: ingresar a SIGMA para aprobar o rechazar la solicitud.',
      '— Sistema SIGMA, Proyecto San Martín',
    ].join('\n');

    await this.transporter.sendMail({ from, to: destinatarios, subject, text });
    console.log(`[SIGMA:HU-46] Email pendiente RRHH enviado a ${destinatarios}`);
  }

  /** HU-46 — notificar aprobación definitiva al trabajador y líder */
  async enviarNotificacionAprobacionDefinitiva(params: {
    destinatarioEmail: string;
    trabajadorNombre: string;
    tipoAusencia: string;
    fechaInicio: string;
    fechaFin: string;
    aprobadoPor: string;
    ccLiderEmail?: string;
  }): Promise<void> {
    const from = `"SIGMA - San Martín" <${this.configService.get<string>('SMTP_USER')}>`;
    const subject = `[SIGMA] Solicitud aprobada: ${params.tipoAusencia} de ${params.trabajadorNombre}`;

    const text = [
      `Hola ${params.trabajadorNombre},`,
      '',
      `Tu solicitud de ${params.tipoAusencia} ha sido aprobada definitivamente.`,
      '',
      `Fechas aprobadas: ${params.fechaInicio} al ${params.fechaFin}`,
      `Aprobado por RRHH: ${params.aprobadoPor}`,
      '',
      'Las fechas han sido bloqueadas en el cronograma general.',
      '— Sistema SIGMA, Proyecto San Martín',
    ].join('\n');

    const cc = params.ccLiderEmail ? { cc: params.ccLiderEmail } : {};
    await this.transporter.sendMail({ from, to: params.destinatarioEmail, subject, text, ...cc });
    console.log(`[SIGMA:HU-46] Email de aprobación definitiva enviado a ${params.destinatarioEmail}`);
  }
}
