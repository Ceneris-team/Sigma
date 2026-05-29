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

/** Une correos separados por coma y elimina duplicados. */
function parseDestinatarios(...partes: (string | undefined)[]): string {
  const emails = new Set<string>();
  for (const parte of partes) {
    if (!parte?.trim()) continue;
    for (const raw of parte.split(',')) {
      const e = raw.trim();
      if (e) emails.add(e);
    }
  }
  return [...emails].join(', ');
}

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
  private readonly logger = new Logger(EmailService.name);
  private transporter: nodemailer.Transporter;

  constructor(private readonly configService: ConfigService) {
    const port = Number(this.configService.get<string>('SMTP_PORT') ?? 587) || 587;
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

  /** Destinatarios HU-45 (para diagnóstico en API). */
  getDestinatariosAusenciaUrgente(): string {
    return parseDestinatarios(
      this.configService.get<string>('AUSENCIA_EMAIL_LIDER'),
      this.configService.get<string>('AUSENCIA_EMAIL_SOPORTE'),
      this.configService.get<string>('AUSENCIA_EMAIL_RRHH'),
      this.configService.get<string>('ALERT_EMAIL_TO'),
    );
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

  /** HU-45 — notificación de alta prioridad por ausencia inesperada confirmada */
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
    const destinatarios = this.getDestinatariosAusenciaUrgente();

    if (!destinatarios) {
      this.logger.warn(
        'Sin destinatarios HU-45 (configure ALERT_EMAIL_TO en backend/.env, no .env.example)',
      );
      throw new Error(
        'No hay destinatarios configurados (ALERT_EMAIL_TO o AUSENCIA_EMAIL_* en backend/.env)',
      );
    }

    const tipoLabels: Record<string, string> = {
      enfermedad: 'Enfermedad',
      emergencia: 'Emergencia personal / accidente',
      permiso: 'Permiso personal',
      vacaciones: 'Vacaciones',
    };
    const tipoLabel = tipoLabels[params.tipoAusencia] ?? params.tipoAusencia;

    const from = `"SIGMA - San Martín" <${this.configService.get<string>('SMTP_USER')}>`;
    const subject = `[SIGMA][ALTA PRIORIDAD] Ausencia inesperada — ${params.trabajadorNombre}`;

    const lineasProyectos = params.proyectos.length
      ? params.proyectos.map(
          (p) =>
            `• Proyecto: ${p.nombre} (${p.puntosPendientes} pts pendientes; fin proyectado ${p.fechaFinProyectada ?? '—'}; +${p.horasRetraso} h est.)`,
        )
      : ['• Proyecto afectado: ninguno asignado activo en el rango de fechas de la ausencia.'];

    const text = [
      'NOTIFICACIÓN DE ALTA PRIORIDAD — Ausencia inesperada confirmada en SIGMA',
      '',
      'Destinatarios: Líder de Proyecto, Soporte Técnico, RRHH',
      '',
      `Trabajador: ${params.trabajadorNombre}`,
      `Tipo de ausencia: ${tipoLabel}`,
      `Período: ${params.fechaInicio} al ${params.fechaFin}`,
      '',
      'Proyecto(s) afectado(s):',
      ...lineasProyectos,
      '',
      'Acción requerida: coordinar reemplazo operativo y comunicación al cliente si aplica.',
      '— Sistema SIGMA · Registro de interrupción en tiempo real (HU-45)',
    ].join('\n');

    await this.transporter.sendMail({
      from,
      to: destinatarios,
      subject,
      text,
      priority: 'high',
      headers: {
        'X-Priority': '1',
        'X-MSMail-Priority': 'High',
        Importance: 'high',
      },
    });

    this.logger.log(
      `Email alta prioridad HU-45 (${params.trabajadorNombre}) → ${destinatarios}`,
    );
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
