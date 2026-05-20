// src/modules/equipos/services/calibracion-alert.service.ts

import { Injectable, Inject } from '@nestjs/common';
import { and, eq, gte, lte } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../../db/schema';
import { equipos, certificadosCalibracion, alertasVencimiento } from '../../../db/schema/equipos';
import { tiposEquipo } from '../../../db/schema/equipos';
import { DB } from '../../../db/tokens';
import { EmailService } from '../../emos-sync/services/email.service';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class CalibracionAlertService {
    constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly emailService: EmailService,
    private readonly configService: ConfigService,
    ) {}

  // ─── Cron diario: detectar próximos a vencer y vencidos ──────────────────

  async verificarYEnviarAlertas(): Promise<void> {
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const hoyStr = hoy.toISOString().split('T')[0];

    const treintaDias = new Date(hoy);
    treintaDias.setDate(hoy.getDate() + 30);
    const treintaDiasStr = treintaDias.toISOString().split('T')[0];

    // Equipos con certificado vigente que vence en los próximos 30 días
    const candidatosPorVencer = await this.db
      .select({
        equipoId:        equipos.id,
        numeroSerie:     equipos.numeroSerie,
        nombreModelo:    equipos.nombreModelo,
        tipoNombre:      tiposEquipo.nombre,
        certId:          certificadosCalibracion.id,
        fechaVencimiento: certificadosCalibracion.fechaVencimiento,
      })
      .from(certificadosCalibracion)
      .innerJoin(equipos,     eq(certificadosCalibracion.equipoId, equipos.id))
      .innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
      .where(
        and(
          eq(certificadosCalibracion.vigente, true),
          eq(equipos.activo, true),
          gte(certificadosCalibracion.fechaVencimiento, hoyStr),
          lte(certificadosCalibracion.fechaVencimiento, treintaDiasStr),
        ),
      );

    for (const c of candidatosPorVencer) {
      const fechaVenc = new Date(c.fechaVencimiento + 'T00:00:00');
      const diffMs = fechaVenc.getTime() - hoy.getTime();
      const diasRestantes = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

      if (diasRestantes < 0) continue;

      await this._procesarAlerta(c, 'por_vencer', diasRestantes);
    }

    // Equipos con calibración ya vencida (sin certificado vigente o fecha superada)
    const vencidos = await this.db
      .select({
        equipoId:        equipos.id,
        numeroSerie:     equipos.numeroSerie,
        nombreModelo:    equipos.nombreModelo,
        tipoNombre:      tiposEquipo.nombre,
        certId:          certificadosCalibracion.id,
        fechaVencimiento: certificadosCalibracion.fechaVencimiento,
      })
      .from(certificadosCalibracion)
      .innerJoin(equipos,     eq(certificadosCalibracion.equipoId, equipos.id))
      .innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
      .where(
        and(
          eq(certificadosCalibracion.vigente, true),
          eq(equipos.activo, true),
          // fecha_vencimiento < hoy
          lte(certificadosCalibracion.fechaVencimiento, hoyStr),
        ),
      );

    for (const c of vencidos) {
      const fechaVenc = new Date(c.fechaVencimiento + 'T00:00:00');
      const diffMs = hoy.getTime() - fechaVenc.getTime();
      const diasVencido = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

      await this._procesarAlerta(c, 'vencida', -diasVencido);
    }
  }

  // ─── Hook: limpiar alertas al cargar nuevo certificado ───────────────────
  // Llamar desde EquiposService.cargarCertificado() después de insertar

  async alertasCesanConNuevoCertificado(equipoId: string): Promise<void> {
    await this.db
      .update(alertasVencimiento)
      .set({
        leida:   true,
        leidaEn: new Date().toISOString(),
      })
      .where(
        and(
          eq(alertasVencimiento.tipoEntidad, 'equipo_calibracion'),
          eq(alertasVencimiento.entidadId, equipoId),
          eq(alertasVencimiento.leida, false),
        ),
      );
  }

  // ─── Listar alertas activas (endpoint in-app) ─────────────────────────────

  async listarAlertasActivas() {
    return this.db
      .select({
        id:              alertasVencimiento.id,
        tipoAlerta:      alertasVencimiento.tipoAlerta,
        enviadaEn:       alertasVencimiento.enviadaEn,
        leida:           alertasVencimiento.leida,
        leidaEn:         alertasVencimiento.leidaEn,
        equipoId:        equipos.id,
        numeroSerie:     equipos.numeroSerie,
        nombreModelo:    equipos.nombreModelo,
        estadoCalibracion: equipos.estadoCalibracion,
        tipoEquipo:      tiposEquipo.nombre,
        fechaVencimiento: certificadosCalibracion.fechaVencimiento,
      })
      .from(alertasVencimiento)
      .innerJoin(equipos,     eq(alertasVencimiento.entidadId, equipos.id))
      .innerJoin(tiposEquipo, eq(equipos.tipoEquipoId, tiposEquipo.id))
      .leftJoin(
        certificadosCalibracion,
        and(
          eq(certificadosCalibracion.equipoId, equipos.id),
          eq(certificadosCalibracion.vigente, true),
        ),
      )
      .where(
        and(
          eq(alertasVencimiento.tipoEntidad, 'equipo_calibracion'),
          eq(alertasVencimiento.leida, false),
        ),
      )
      .orderBy(alertasVencimiento.enviadaEn);
  }

  // ─── Marcar alerta como leída ─────────────────────────────────────────────

  async marcarLeida(alertaId: string): Promise<void> {
    await this.db
      .update(alertasVencimiento)
      .set({ leida: true, leidaEn: new Date().toISOString() })
      .where(eq(alertasVencimiento.id, alertaId));
  }

  // ─── Helper: deduplicar y enviar ─────────────────────────────────────────

  private async _procesarAlerta(
    equipo: { equipoId: string; certId: string; numeroSerie: string; nombreModelo: string | null; tipoNombre: string; fechaVencimiento: string },
    tipoAlerta: 'por_vencer' | 'vencida',
    dias: number,
  ): Promise<void> {
    const emailDestino = this.configService.get<string>('ALERT_EMAIL_TO') ?? '';

    // Verificar si ya existe alerta no leída del mismo tipo para este equipo
    const yaExiste = await this.db
      .select({ id: alertasVencimiento.id })
      .from(alertasVencimiento)
      .where(
        and(
          eq(alertasVencimiento.tipoEntidad, 'equipo_calibracion'),
          eq(alertasVencimiento.entidadId, equipo.equipoId),
          eq(alertasVencimiento.tipoAlerta, tipoAlerta as any),
          eq(alertasVencimiento.leida, false),
        ),
      )
      .limit(1);

    if (yaExiste.length > 0) {
      console.log(`[SIGMA:AlertaCAL] Ya existe alerta ${tipoAlerta} para equipo ${equipo.numeroSerie} — omitiendo`);
      return;
    }

    // Registrar en la tabla
    await this.db.insert(alertasVencimiento).values({
      tipoEntidad:  'equipo_calibracion',
      entidadId:    equipo.equipoId,
      tipoAlerta:   tipoAlerta as any,
      emailDestino,
    });

    // Enviar email
    await this.emailService.enviarAlertaCalibracion({
      numeroSerie:     equipo.numeroSerie,
      nombreModelo:    equipo.nombreModelo,
      tipoEquipo:      equipo.tipoNombre,
      fechaVencimiento: equipo.fechaVencimiento,
      dias,
      tipoAlerta,
    });
  }
}