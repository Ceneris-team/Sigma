import { Injectable } from '@nestjs/common';
import { eq, desc } from 'drizzle-orm';
import { db } from '../../../db';
import {
  emos,
  emosStaging,
  emosSyncLog,
  personal,
} from '../../../db/schema';
import { CenerisDbService } from './ceneris-db.service';
import { EmoSyncResultDto } from '../dto/emo-sync-result.dto';

@Injectable()
export class EmosSyncService {
  constructor(private readonly cenerisDbService: CenerisDbService) {}

  async ejecutarSincronizacion(
    trigger: 'cron' | 'manual',
    usuarioId?: string,
  ): Promise<EmoSyncResultDto> {
    console.log(`[SIGMA:EmoSync] Iniciando sincronización — trigger: ${trigger}`);

    const [logRecord] = await db
      .insert(emosSyncLog)
      .values({
        trigger,
        usuarioId: usuarioId ? parseInt(usuarioId, 10) : null,
        estado: 'en_proceso',
      })
      .returning();

    const online = await this.cenerisDbService.getEstadoConexion();

    if (!online) {
      await db
        .update(emosSyncLog)
        .set({
          finalizadoEn: new Date(),
          estado: 'offline',
          observaciones: 'OFFLINE: ceneris-db no disponible',
        })
        .where(eq(emosSyncLog.id, logRecord.id));

      console.log('[SIGMA:EmoSync] ceneris-db no disponible — sync abortado');

      return {
        syncLogId: logRecord.id,
        estado: 'offline',
        iniciadoEn: logRecord.iniciadoEn,
        finalizadoEn: new Date(),
        totalProcesados: 0,
        totalNuevos: 0,
        totalActualizados: 0,
        totalDescartados: 0,
        observaciones: 'OFFLINE: ceneris-db no disponible',
      };
    }

    const registrosCeneris = await this.cenerisDbService.getAllEmosVigentes();
    const totales = { procesados: 0, nuevos: 0, actualizados: 0, descartados: 0 };

    for (const registro of registrosCeneris) {
      const [stagingRecord] = await db
        .insert(emosStaging)
        .values({
          syncLogId: logRecord.id,
          dni: registro.dni,
          trabajadorExternoId: registro.trabajadorExternoId,
          nombres: registro.nombres,
          apellidoPaterno: registro.apellidoPaterno,
          apellidoMaterno: registro.apellidoMaterno,
          cargo: registro.cargo,
          emoIdExterno: registro.emoId,
          aptitud: registro.aptitud,
          fechaVencimiento: registro.fechaVencimiento,
          fechaEmision: registro.fechaEmision,
          tipoEmo: registro.tipoEmo,
          estadoEmo: registro.estado,
          restriccion: registro.restriccion,
          archivoPdf: registro.archivoPdf,
          estadoSync: 'pendiente',
        })
        .returning();

      const [personalRecord] = await db
        .select()
        .from(personal)
        .where(eq(personal.dni, registro.dni));

      if (!personalRecord) {
        await db
          .update(emosStaging)
          .set({
            estadoSync: 'descartado',
            motivoDescarte: 'Personal no encontrado en SIGMA',
          })
          .where(eq(emosStaging.id, stagingRecord.id));
        totales.descartados++;
        continue;
      }

      if (!registro.emoId || !registro.fechaVencimiento || !registro.aptitud) {
        await db
          .update(emosStaging)
          .set({
            estadoSync: 'descartado',
            motivoDescarte: 'Sin EMO vigente en ceneris-db',
          })
          .where(eq(emosStaging.id, stagingRecord.id));
        totales.descartados++;
        continue;
      }

      const [emoExistente] = await db
        .select()
        .from(emos)
        .where(eq(emos.refExternaId, registro.emoId));

      if (!emoExistente) {
        await db.insert(emos).values({
          personalId: personalRecord.id,
          refExternaId: registro.emoId,
          fechaEmision: registro.fechaEmision,
          fechaVencimiento: registro.fechaVencimiento,
          aptitud: registro.aptitud,
          restricciones: registro.restriccion,
          tipoEmo: registro.tipoEmo,
          vigente: true,
          fuenteOrigen: 'sistema_externo',
          archivoPdfUrl: registro.archivoPdf,
        });
        totales.nuevos++;
      } else if (
        emoExistente.fechaVencimiento?.getTime() !==
        registro.fechaVencimiento.getTime()
      ) {
        await db
          .update(emos)
          .set({
            fechaVencimiento: registro.fechaVencimiento,
            aptitud: registro.aptitud,
            restricciones: registro.restriccion,
            archivoPdfUrl: registro.archivoPdf,
            updatedAt: new Date(),
          })
          .where(eq(emos.id, emoExistente.id));
        totales.actualizados++;
      } else {
        await db
          .update(emosStaging)
          .set({
            estadoSync: 'descartado',
            motivoDescarte: 'Sin cambios respecto al registro existente',
          })
          .where(eq(emosStaging.id, stagingRecord.id));
        totales.descartados++;
        continue;
      }

      await db
        .update(emosStaging)
        .set({ estadoSync: 'procesado' })
        .where(eq(emosStaging.id, stagingRecord.id));

      totales.procesados++;
    }

    await db
      .update(emosSyncLog)
      .set({
        finalizadoEn: new Date(),
        estado: 'completado',
        totalProcesados: totales.procesados,
        totalNuevos: totales.nuevos,
        totalActualizados: totales.actualizados,
        totalDescartados: totales.descartados,
      })
      .where(eq(emosSyncLog.id, logRecord.id));

    console.log(
      `[SIGMA:EmoSync] Sync completado — nuevos: ${totales.nuevos}, actualizados: ${totales.actualizados}, descartados: ${totales.descartados}`,
    );

    return {
      syncLogId: logRecord.id,
      estado: 'completado',
      iniciadoEn: logRecord.iniciadoEn,
      finalizadoEn: new Date(),
      totalProcesados: totales.procesados,
      totalNuevos: totales.nuevos,
      totalActualizados: totales.actualizados,
      totalDescartados: totales.descartados,
      observaciones: null,
    };
  }

  async getEstadoSync(): Promise<{
    ultimoSync: typeof emosSyncLog.$inferSelect | null;
    online: boolean;
  }> {
    const [ultimoSync] = await db
      .select()
      .from(emosSyncLog)
      .orderBy(desc(emosSyncLog.id))
      .limit(1);

    const online = await this.cenerisDbService.getEstadoConexion();

    return {
      ultimoSync: ultimoSync ?? null,
      online,
    };
  }
}
