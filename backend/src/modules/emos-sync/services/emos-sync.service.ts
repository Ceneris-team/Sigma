import { Injectable } from '@nestjs/common';
import { eq, desc, and, isNotNull } from 'drizzle-orm';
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

    // ── 1. SYNC COMPLETO DE TRABAJADORES (HEADCOUNT) ───────────────────────────
    console.log('[SIGMA:EmoSync] Sincronizando headcount completo de Ceneris...');
    const areasMap = await this.cenerisDbService.getAreas();
    console.log(`[SIGMA:EmoSync] ${areasMap.size} áreas obtenidas de Ceneris`);

    const trabajadoresCeneris = await this.cenerisDbService.getTrabajadoresConAreas();
    console.log(`[SIGMA:EmoSync] ${trabajadoresCeneris.length} trabajadores activos obtenidos`);

    let headcountNuevos = 0;
    let headcountActualizados = 0;
    for (const tra of trabajadoresCeneris) {
      const apellidos = `${tra.apellidoPaterno} ${tra.apellidoMaterno}`.trim();
      const areaNombre = tra.areaId ? (areasMap.get(tra.areaId) ?? null) : null;

      const [existing] = await db
        .select({ id: personal.id })
        .from(personal)
        .where(eq(personal.dni, tra.dni))
        .limit(1);

      if (!existing) {
        await db.insert(personal).values({
          dni: tra.dni,
          nombres: tra.nombres,
          apellidos,
          cargo: tra.cargo,
          areaNombre,
          activo: true,
        });
        headcountNuevos++;
      } else {
        await db
          .update(personal)
          .set({
            nombres: tra.nombres,
            apellidos,
            cargo: tra.cargo,
            areaNombre,
            activo: true,
            updatedAt: new Date().toISOString(),
          })
          .where(eq(personal.dni, tra.dni));
        headcountActualizados++;
      }
    }
    console.log(`[SIGMA:EmoSync] Headcount: ${headcountNuevos} nuevos, ${headcountActualizados} actualizados`);

    // ── 2. SYNC DE EMOs (comportamiento existente) ──────────────────────────────
    const registrosCeneris = await this.cenerisDbService.getAllEmosVigentes();

    // Insertar/actualizar personal (solo una vez por DNI)
    const dniVistos = new Set<string>();
    for (const registro of registrosCeneris) {
      if (dniVistos.has(registro.dni)) continue;
      dniVistos.add(registro.dni);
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
    const emosPorPersonal = new Map<string, { fechaVencimiento: string | null; emoId: string }[]>();

    // Procesar cada EMO (puede haber múltiples por trabajador)
    for (const registro of registrosCeneris) {
      const fechaVencimientoStr = toDateStr(registro.fechaVencimiento);
      const fechaProgramadaStr = toDateStr(registro.fechaProgramada);
      const fechaRealizacionStr = toDateStr(registro.fechaRealizacion);
      const fechaEmisionStr = fechaRealizacionStr; // usar fecha_realizacion como emision

      // Determinar si tiene datos mínimos para guardar
      const tieneEmo = !!registro.emoId;
      const tieneFechaVencimiento = !!fechaVencimientoStr;
      const tieneFechaProgramada = !!fechaProgramadaStr;
      const tieneAptitud = !!registro.aptitud;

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
            fechaProgramada: fechaProgramadaStr,
            fechaRealizacion: fechaRealizacionStr,
            estado: registro.estado,
            proyectoNombre: registro.proyectoNombre,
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

      // Descartar solo si NO tiene emoId (registro de trabajador sin EMO)
      if (!tieneEmo) {
        await db
          .update(emosStaging)
          .set({ estadoSync: 'descartado', errorMensaje: 'Sin EMO asociado en ceneris-db' })
          .where(eq(emosStaging.id, stagingRecord.id));
        totales.descartados++;
        continue;
      }

      const estadoAptitud = registro.aptitud ? mapAptitud(registro.aptitud) : null;

      // Rastrear EMOs por personal para luego marcar el más reciente como vigente
      const lista = emosPorPersonal.get(personalRecord.id) ?? [];
      lista.push({ fechaVencimiento: fechaVencimientoStr, emoId: registro.emoId! });
      emosPorPersonal.set(personalRecord.id, lista);

      const [emoExistente] = await db
        .select()
        .from(emos)
        .where(eq(emos.refExternaId, registro.emoId!));

      if (!emoExistente) {
        await db.insert(emos).values({
          personalId: personalRecord.id,
          refExternaId: registro.emoId!,
          stagingId: stagingRecord.id,
          fechaEmision: fechaEmisionStr,
          fechaVencimiento: fechaVencimientoStr,
          estadoAptitud: estadoAptitud ?? 'apto',
          restricciones: registro.restriccion,
          vigente: true, // temporal, se ajusta al final
          fuenteOrigen: 'sistema_externo',
        });
        totales.nuevos++;
      } else if (
        emoExistente.fechaVencimiento !== fechaVencimientoStr ||
        emoExistente.estadoAptitud !== (estadoAptitud ?? 'apto') ||
        emoExistente.restricciones !== registro.restriccion
      ) {
        await db
          .update(emos)
          .set({
            fechaVencimiento: fechaVencimientoStr,
            estadoAptitud: estadoAptitud ?? 'apto',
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

    // Ajustar flag vigente: solo el EMO con fecha de vencimiento más reciente por trabajador
    // Si un trabajador tiene EMOs programados (sin fecha_vencimiento), no compiten por vigente
    for (const [personalId, emoList] of emosPorPersonal.entries()) {
      // Filtrar solo los que tienen fecha de vencimiento para determinar vigente
      const conVencimiento = emoList.filter((e) => !!e.fechaVencimiento);
      if (conVencimiento.length === 0) continue;

      conVencimiento.sort((a, b) => (a.fechaVencimiento! > b.fechaVencimiento! ? -1 : 1));
      const masRecienteEmoId = conVencimiento[0].emoId;

      const emosDb = await db
        .select({ id: emos.id, refExternaId: emos.refExternaId })
        .from(emos)
        .where(eq(emos.personalId, personalId));

      for (const emoDb of emosDb) {
        const debeSerVigente = emoDb.refExternaId === masRecienteEmoId;
        await db
          .update(emos)
          .set({ vigente: debeSerVigente, updatedAt: new Date().toISOString() })
          .where(eq(emos.id, emoDb.id));
      }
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
        observaciones: `Headcount sync: ${headcountNuevos} nuevos, ${headcountActualizados} actualizados de ${trabajadoresCeneris.length} trabajadores`,
      })
      .where(eq(emosSyncLog.id, logRecord.id));

    console.log(
      `[SIGMA:EmoSync] Sync completado — headcount: ${headcountNuevos} nuevos, ${headcountActualizados} actualizados | EMOs: nuevos: ${totales.nuevos}, actualizados: ${totales.actualizados}, descartados: ${totales.descartados}, trabajadores con EMO: ${emosPorPersonal.size}`,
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
