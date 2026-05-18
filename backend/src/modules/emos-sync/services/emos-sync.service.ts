import { Injectable } from '@nestjs/common';
import { eq, desc } from 'drizzle-orm';
import { db } from '../../../db';
import { emos, emosStaging, emosSyncLog, personal } from '../../../db/schema';
import { CenerisDbService } from './ceneris-db.service';
import { EmoSyncResultDto } from '../dto/emo-sync-result.dto';

@Injectable()
export class EmosSyncService {
  constructor(private readonly cenerisDbService: CenerisDbService) {}

  async ejecutarSincronizacion(
    mecanismo: 'cron' | 'manual',
    ejecutadoPor?: string,
  ): Promise<EmoSyncResultDto> {
    console.log(`[SIGMA:EmoSync] Iniciando sincronización — mecanismo: ${mecanismo}`);

    const [logRecord] = await db
      .insert(emosSyncLog)
      .values({ mecanismo, ejecutadoPor: ejecutadoPor ?? null })
      .returning();

    try {
      return await this.ejecutarSincronizacionCore(logRecord, ejecutadoPor);
    } catch (error: any) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      const finalizadoEn = new Date().toISOString();
      console.error(`[SIGMA:EmoSync] Error inesperado: ${errorMsg}`, error);

      try {
        await db
          .update(emosSyncLog)
          .set({ finalizadoEn, observaciones: `ERROR: ${errorMsg}` })
          .where(eq(emosSyncLog.id, logRecord.id));
      } catch (dbError) {
        console.error('[SIGMA:EmoSync] Falló registrar error en log:', dbError);
      }

      throw error;
    }
  }

  private async ejecutarSincronizacionCore(
    logRecord: typeof emosSyncLog.$inferSelect,
    ejecutadoPor?: string,
  ): Promise<EmoSyncResultDto> {
    const online = await this.cenerisDbService.getEstadoConexion();

    if (!online) {
      await db
        .update(emosSyncLog)
        .set({
          finalizadoEn: new Date().toISOString(),
          observaciones: 'OFFLINE: ceneris-db no disponible',
        })
        .where(eq(emosSyncLog.id, logRecord.id));

      console.log('[SIGMA:EmoSync] ceneris-db no disponible — sync abortado');

      return {
        syncLogId: logRecord.id,
        estado: 'offline',
        iniciadoEn: logRecord.iniciadoEn,
        finalizadoEn: new Date().toISOString(),
        totalProcesados: 0,
        totalNuevos: 0,
        totalActualizados: 0,
        totalDescartados: 0,
        observaciones: 'OFFLINE: ceneris-db no disponible',
      };
    }

    const registrosCeneris = await this.cenerisDbService.getAllEmosVigentes();

    console.log(`[SIGMA:EmoSync] Sincronizando ${registrosCeneris.length} trabajadores en sigma_db`);
    for (const registro of registrosCeneris) {
      const apellidos = `${registro.apellidoPaterno} ${registro.apellidoMaterno}`.trim();
      await db
        .insert(personal)
        .values({
          dni: registro.dni,
          nombres: registro.nombres,
          apellidos,
          cargo: registro.cargo || null,
          activo: true,
        })
        .onConflictDoUpdate({
          target: personal.dni,
          set: {
            nombres: registro.nombres,
            apellidos,
            cargo: registro.cargo || null,
            updatedAt: new Date().toISOString(),
          },
        });
    }

    const totales = { procesados: 0, nuevos: 0, actualizados: 0, descartados: 0 };

    for (const registro of registrosCeneris) {
      const fechaVencimientoStr = toDateStr(registro.fechaVencimiento);
      const fechaEmisionStr = toDateStr(registro.fechaEmision);

      const [stagingRecord] = await db
        .insert(emosStaging)
        .values({
          syncLogId: logRecord.id,
          dniPersonal: registro.dni,
          refExternaId: registro.emoId ?? registro.trabajadorExternoId,
          fechaEmision: fechaEmisionStr,
          fechaVencimiento: fechaVencimientoStr,
          estadoAptitudRaw: registro.aptitud,
          restriccionesRaw: registro.restriccion,
          datosClinicosJson: {
            tipoEmo: registro.tipoEmo,
            archivoPdf: registro.archivoPdf,
            nombres: registro.nombres,
            apellidos: registro.apellidoPaterno,
          },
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
          .set({ estadoSync: 'descartado', errorMensaje: 'Personal no encontrado en SIGMA' })
          .where(eq(emosStaging.id, stagingRecord.id));
        totales.descartados++;
        continue;
      }

      if (!registro.emoId || !fechaVencimientoStr || !registro.aptitud) {
        await db
          .update(emosStaging)
          .set({ estadoSync: 'descartado', errorMensaje: 'Sin EMO vigente en ceneris-db' })
          .where(eq(emosStaging.id, stagingRecord.id));
        totales.descartados++;
        continue;
      }

      const estadoAptitud = mapAptitud(registro.aptitud);

      const [emoExistente] = await db
        .select()
        .from(emos)
        .where(eq(emos.refExternaId, registro.emoId));

      if (!emoExistente) {
        await db.insert(emos).values({
          personalId: personalRecord.id,
          refExternaId: registro.emoId,
          stagingId: stagingRecord.id,
          fechaEmision: fechaEmisionStr ?? new Date().toISOString().split('T')[0],
          fechaVencimiento: fechaVencimientoStr,
          estadoAptitud,
          restricciones: registro.restriccion,
          vigente: true,
          fuenteOrigen: 'sistema_externo',
        });
        totales.nuevos++;
      } else if (emoExistente.fechaVencimiento !== fechaVencimientoStr) {
        await db
          .update(emos)
          .set({
            fechaVencimiento: fechaVencimientoStr,
            estadoAptitud,
            restricciones: registro.restriccion,
            updatedAt: new Date().toISOString(),
          })
          .where(eq(emos.id, emoExistente.id));
        totales.actualizados++;
      } else {
        await db
          .update(emosStaging)
          .set({ estadoSync: 'descartado', errorMensaje: 'Sin cambios respecto al registro existente' })
          .where(eq(emosStaging.id, stagingRecord.id));
        totales.descartados++;
        continue;
      }

      await db
        .update(emosStaging)
        .set({ estadoSync: 'procesado', procesadoEn: new Date().toISOString() })
        .where(eq(emosStaging.id, stagingRecord.id));

      totales.procesados++;
    }

    const finalizadoEn = new Date().toISOString();
    await db
      .update(emosSyncLog)
      .set({
        finalizadoEn,
        totalRecibidos: registrosCeneris.length,
        totalProcesados: totales.procesados,
        totalErrores: 0,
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
      finalizadoEn,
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
      .orderBy(desc(emosSyncLog.iniciadoEn))
      .limit(1);

    const online = await this.cenerisDbService.getEstadoConexion();

    return { ultimoSync: ultimoSync ?? null, online };
  }
}

function toDateStr(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  if (typeof d === 'string') return d.split('T')[0];
  return d.toISOString().split('T')[0];
}

function mapAptitud(aptitud: string): 'apto' | 'apto_con_restricciones' | 'no_apto' {
  const lower = aptitud.toLowerCase();
  if (lower.includes('no apto') || lower.includes('no_apto')) return 'no_apto';
  if (lower.includes('restricci')) return 'apto_con_restricciones';
  return 'apto';
}
