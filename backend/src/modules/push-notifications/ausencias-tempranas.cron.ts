import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { eq, and, sql, isNull, gte, lte } from 'drizzle-orm';
import { Inject } from '@nestjs/common';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { ausencias } from '../../db/schema/personal';
import { personal, usuarios, pushTokens } from '../../db/schema/auth';
import { DB } from '../../db/tokens';
import { PushNotificationService } from '../push-notifications/push-notifications.service';

/**
 * Cron job para Requerimiento #16: notificar antes de las 8am cualquier
 * ausencia aprobada que inicia hoy. Complementa a HU-45 (que ya envía email
 * al confirmar la ausencia). Aquí enviamos PUSH al celular de Liliana y al
 * equipo de soporte como recordatorio del inicio de jornada.
 */
@Injectable()
export class AusenciasTempranasCron {
  private readonly logger = new Logger(AusenciasTempranasCron.name);

  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly pushService: PushNotificationService,
  ) {}

  /** Corre todos los días a las 7:30am (hora servidor). */
  @Cron('0 30 7 * * *', { name: 'ausencias-tempranas-7am' })
  async notificarAusenciasTempranas() {
    const hoy = new Date().toISOString().slice(0, 10);
    this.logger.log(`[HU-16] Buscando ausencias que inician hoy ${hoy}`);

    const ausenciasHoy = await this.db
      .select({
        id: ausencias.id,
        personalId: ausencias.personalId,
        tipo: ausencias.tipo,
        motivo: ausencias.motivo,
        fechaInicio: ausencias.fechaInicio,
        fechaFin: ausencias.fechaFin,
        personalNombre: personal.nombres,
        personalApellido: personal.apellidos,
        personalDni: personal.dni,
        proyectoNombre: sql<string>`(
          SELECT p.nombre FROM proyecto_personal pp
          INNER JOIN proyectos p ON p.id = pp.proyecto_id
          WHERE pp.personal_id = ${ausencias.personalId}
            AND pp.fecha_desasignacion IS NULL
            AND p.estado = 'activo'
          ORDER BY p.fecha_inicio DESC
          LIMIT 1
        )`,
      })
      .from(ausencias)
      .innerJoin(personal, eq(personal.id, ausencias.personalId))
      .where(
        and(
          eq(ausencias.fechaInicio, hoy),
          sql`${ausencias.estado} IN ('aprobada', 'aprobado_lider')`,
          isNull(ausencias.notificacionPushEn),
        ),
      );

    if (ausenciasHoy.length === 0) {
      this.logger.log(`[HU-16] Sin ausencias que notificar para hoy`);
      return;
    }

    this.logger.log(`[HU-16] ${ausenciasHoy.length} ausencia(s) a notificar`);

    let totalPushes = 0;
    for (const a of ausenciasHoy) {
      const nombreCompleto = `${a.personalNombre} ${a.personalApellido}`;
      const titulo = `⚠️ Ausencia hoy: ${nombreCompleto}`;
      const cuerpo = [
        `Tipo: ${a.tipo}`,
        a.proyectoNombre ? `Proyecto activo: ${a.proyectoNombre}` : null,
        a.motivo ? `Motivo: ${a.motivo}` : null,
      ]
        .filter(Boolean)
        .join(' · ');

      // Enviar a todos los usuarios con rol "Líder" o "Soporte"
      const [lider, soporte] = await Promise.all([
        this.pushService.enviarARol('Líder', { title: titulo, body: cuerpo, data: { tipo: 'ausencia_temprana', ausenciaId: a.id } }),
        this.pushService.enviarARol('Soporte', { title: titulo, body: cuerpo, data: { tipo: 'ausencia_temprana', ausenciaId: a.id } }),
      ]);

      const total = (lider.enviados + soporte.enviados);
      totalPushes += total;
      this.logger.log(`[HU-16] Ausencia ${a.id} → ${total} push(es) | líder=${lider.enviados} soporte=${soporte.enviados}`);

      // Marcar como notificada
      const huboError = (lider.errores + soporte.errores) > 0;
      await this.db
        .update(ausencias)
        .set({
          notificacionPushEn: new Date().toISOString(),
          notificacionPushError: huboError ? 'Errores en envío push, revisar logs' : null,
        })
        .where(eq(ausencias.id, a.id));
    }

    this.logger.log(`[HU-16] Total pushes enviados: ${totalPushes}`);
  }
}
