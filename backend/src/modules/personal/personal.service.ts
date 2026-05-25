import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { personal } from '../../db/schema/auth';
import { emos, emosStaging, emosSyncLog, alertasEmo } from '../../db/schema/emos';
import { sedesMineras, proyectos, proyectoPersonal, clientes } from '../../db/schema/proyectos';
import { DB } from '../../db/tokens';
import { CenerisDbService } from '../emos-sync/services/ceneris-db.service';
import type { QueryPersonalDto } from './dto/query-personal.dto';

// ── Tipos exportados ──────────────────────────────────────────────────────────

export type EstadoEmo = 'vigente' | 'por_vencer' | 'vencido' | 'sin_emo';

export interface EmoPersonalItem {
  personalId: string;
  nombres: string;
  apellidos: string;
  dni: string;
  cargo: string | null;
  emoId: string | null;
  fechaEmision: string | null;
  fechaVencimiento: string | null;
  estadoAptitud: 'apto' | 'apto_con_restricciones' | 'no_apto' | null;
  estadoEmo: EstadoEmo;
  diasParaVencer: number | null;
  restricciones: string | null;
  vigente: boolean;
}

export interface EmosResumen {
  totalPersonal: number;
  aptosCampo: number;
  porVencer: number;
  vencidos: number;
  sinEmo: number;
  ultimaSincronizacion: string | null;
}

// ── Tipos internos ────────────────────────────────────────────────────────────

type PersonalRow = {
  id: string;
  dni: string;
  nombres: string;
  apellidos: string;
  cargo: string | null;
};

type EmoRow = {
  id: string;
  personalId: string;
  fechaEmision: string | null;
  fechaVencimiento: string | null;
  estadoAptitud: 'apto' | 'apto_con_restricciones' | 'no_apto' | null;
  restricciones: string | null;
  vigente: boolean;
};

// ── Servicio ──────────────────────────────────────────────────────────────────

@Injectable()
export class PersonalService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly cenerisDbService: CenerisDbService,
  ) { }

  // ── Disponibilidad (SM-81 / SM-83) ─────────────────────────────────────────

  /**
   * Retorna el listado de personal activo con filtros opcionales.
   * SM-81 / SM-83: solo devuelve personal con activo = true.
   */
  async findAll(query: QueryPersonalDto) {
    const soloInactivos = query.soloInactivos === 'true';
    const conditions = [eq(personal.activo, !soloInactivos)];

    if (!soloInactivos && query.disponibilidad) {
      conditions.push(eq(personal.disponibilidad, query.disponibilidad));
    }

    if (query.sedeId) {
      conditions.push(eq(personal.sedeId, query.sedeId));
    }

    return this.db
      .select({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        cargo: personal.cargo,
        disponibilidad: personal.disponibilidad,
        diasDescansoAcumulados: personal.diasDescansoAcumulados,
        fechaRetornoEstimada: personal.fechaRetornoEstimada,
        activo: personal.activo,
        // Sede
        sedeId: personal.sedeId,
        sedeNombre: sedesMineras.nombre,
        sedeUbicacion: sedesMineras.ubicacion,
      })
      .from(personal)
      .leftJoin(sedesMineras, eq(personal.sedeId, sedesMineras.id))
      .where(and(...conditions))
      .orderBy(personal.apellidos, personal.nombres);
  }

  /** Retorna un resumen con conteo por estado de disponibilidad e inactivos */
  async getResumen() {
    const [activos, [inactivosRow]] = await Promise.all([
      this.db
        .select({ disponibilidad: personal.disponibilidad })
        .from(personal)
        .where(eq(personal.activo, true)),
      this.db
        .select({ count: sql<number>`cast(count(*) as int)` })
        .from(personal)
        .where(eq(personal.activo, false)),
    ]);

    const conteo: Record<string, number> = {};
    for (const p of activos) {
      conteo[p.disponibilidad] = (conteo[p.disponibilidad] ?? 0) + 1;
    }

    return {
      total: activos.length,
      porEstado: conteo,
      inactivo: inactivosRow?.count ?? 0,
    };
  }

  // ── EMOs ──────────────────────────────────────────────────────────────────

  calcularEstadoEmo(fechaVencimiento: string | null): EstadoEmo {
    if (!fechaVencimiento) return 'sin_emo';

    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const vencimiento = new Date(fechaVencimiento + 'T00:00:00');
    const diffMs = vencimiento.getTime() - hoy.getTime();
    const diffDias = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

    if (diffDias < 0) return 'vencido';
    if (diffDias <= 30) return 'por_vencer';
    return 'vigente';
  }

  protected calcularDiasParaVencer(fechaVencimiento: string | null): number | null {
    if (!fechaVencimiento) return null;

    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const vencimiento = new Date(fechaVencimiento + 'T00:00:00');
    const diffMs = vencimiento.getTime() - hoy.getTime();
    return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  }

  protected async fetchPersonalActivo(): Promise<PersonalRow[]> {
    return this.db
      .select({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        cargo: personal.cargo,
      })
      .from(personal)
      .where(eq(personal.activo, true))
      .orderBy(personal.apellidos, personal.nombres);
  }

  protected async fetchUltimosEmos(): Promise<EmoRow[]> {
    return this.db
      .select({
        id: emos.id,
        personalId: emos.personalId,
        fechaEmision: emos.fechaEmision,
        fechaVencimiento: emos.fechaVencimiento,
        estadoAptitud: emos.estadoAptitud,
        restricciones: emos.restricciones,
        vigente: emos.vigente,
      })
      .from(emos)
      .orderBy(emos.personalId, desc(emos.fechaVencimiento));
  }

  protected async fetchUltimaSincronizacion(): Promise<string | null> {
    const [ultimo] = await this.db
      .select({ finalizadoEn: emosSyncLog.finalizadoEn })
      .from(emosSyncLog)
      .where(isNotNull(emosSyncLog.finalizadoEn))
      .orderBy(desc(emosSyncLog.finalizadoEn))
      .limit(1);

    return ultimo?.finalizadoEn ?? null;
  }

  private buildLatestEmoMap(emosList: EmoRow[]): Map<string, EmoRow> {
    const map = new Map<string, EmoRow>();
    for (const emo of emosList) {
      if (!map.has(emo.personalId)) {
        map.set(emo.personalId, emo);
      }
    }
    return map;
  }

  private buildItem(p: PersonalRow, emo?: EmoRow | null): EmoPersonalItem {
    const fechaVencimiento = emo?.fechaVencimiento ?? null;
    const estadoEmo = this.calcularEstadoEmo(fechaVencimiento);

    return {
      personalId: p.id,
      nombres: p.nombres,
      apellidos: p.apellidos,
      dni: p.dni,
      cargo: p.cargo,
      emoId: emo?.id ?? null,
      fechaEmision: emo?.fechaEmision ?? null,
      fechaVencimiento,
      estadoAptitud: emo?.estadoAptitud ?? null,
      estadoEmo,
      diasParaVencer: this.calcularDiasParaVencer(fechaVencimiento),
      restricciones: emo?.restricciones ?? null,
      vigente: emo?.vigente ?? false,
    };
  }

  async getEmosPersonal(): Promise<EmoPersonalItem[]> {
    console.log('[SIGMA:Personal] Consultando EMOs del personal activo');

    const [personalList, emosList] = await Promise.all([
      this.fetchPersonalActivo(),
      this.fetchUltimosEmos(),
    ]);

    const latestEmoMap = this.buildLatestEmoMap(emosList);
    return personalList.map((p) => this.buildItem(p, latestEmoMap.get(p.id)));
  }

  async getEmoPersonal(id: string): Promise<EmoPersonalItem> {
    console.log(`[SIGMA:Personal] Consultando EMO del trabajador ${id}`);

    const [persona] = await this.db
      .select({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        cargo: personal.cargo,
      })
      .from(personal)
      .where(eq(personal.id, id))
      .limit(1);

    if (!persona) {
      throw new NotFoundException(`Trabajador con ID ${id} no encontrado.`);
    }

    const [ultimoEmo] = await this.db
      .select({
        id: emos.id,
        personalId: emos.personalId,
        fechaEmision: emos.fechaEmision,
        fechaVencimiento: emos.fechaVencimiento,
        estadoAptitud: emos.estadoAptitud,
        restricciones: emos.restricciones,
        vigente: emos.vigente,
      })
      .from(emos)
      .where(eq(emos.personalId, id))
      .orderBy(desc(emos.fechaVencimiento))
      .limit(1);

    return this.buildItem(persona, ultimoEmo ?? null);
  }

  async getEmosPorPersonal(id: string) {
    console.log(`[SIGMA:Personal] Consultando historial de EMOs del trabajador ${id}`);

    const [persona] = await this.db
      .select({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        cargo: personal.cargo,
      })
      .from(personal)
      .where(eq(personal.id, id))
      .limit(1);

    if (!persona) {
      throw new NotFoundException(`Trabajador con ID ${id} no encontrado.`);
    }

    // Traer historial completo desde Ceneris (incluye proyecto)
    const emosCeneris = await this.cenerisDbService.getHistorialEmosPorDni(persona.dni);

    // Mapear al formato que espera el frontend
    const emosList = emosCeneris
      .filter((c) => c.emoId !== null) // solo EMOs reales (no trabajadores sin EMO)
      .map((c) => ({
        id: c.emoId!,
        personalId: id,
        fechaEmision: c.fechaRealizacion ? new Date(c.fechaRealizacion).toISOString().split('T')[0] : null,
        fechaVencimiento: c.fechaVencimiento ? new Date(c.fechaVencimiento).toISOString().split('T')[0] : null,
        estadoAptitud: c.aptitud ?? null,
        restricciones: c.restriccion ?? null,
        vigente: false, // se determina después
        fuenteOrigen: 'sistema_externo' as const,
        refExternaId: c.emoId!,
        datosClinicosJson: {
          proyectoNombre: c.subproyectoCodigo ?? c.proyectoNombre ?? null,
          tipoEmo: c.tipoEmo ?? null,
        },
        createdAt: new Date().toISOString(),
      }));

    // Marcar el más reciente (por fecha_vencimiento) como vigente
    if (emosList.length > 0) {
      const conVencimiento = emosList.filter((e) => e.fechaVencimiento !== null);
      if (conVencimiento.length > 0) {
        conVencimiento.sort((a, b) => (new Date(b.fechaVencimiento!) > new Date(a.fechaVencimiento!) ? 1 : -1));
        conVencimiento[0].vigente = true;
      } else {
        // Si ninguno tiene vencimiento, marcar el primero (más reciente)
        emosList[0].vigente = true;
      }
    }

    return {
      personal: persona,
      emos: emosList,
    };
  }

  async getEmosResumen(): Promise<EmosResumen> {
    console.log('[SIGMA:Personal] Generando resumen de EMOs');

    const [items, ultimaSincronizacion] = await Promise.all([
      this.getEmosPersonal(),
      this.fetchUltimaSincronizacion(),
    ]);

    return {
      totalPersonal: items.length,
      aptosCampo: items.filter(
        (i) =>
          (i.estadoAptitud === 'apto' || i.estadoAptitud === 'apto_con_restricciones') &&
          i.estadoEmo === 'vigente',
      ).length,
      porVencer: items.filter((i) => i.estadoEmo === 'por_vencer').length,
      vencidos: items.filter((i) => i.estadoEmo === 'vencido').length,
      sinEmo: items.filter((i) => i.estadoEmo === 'sin_emo').length,
      ultimaSincronizacion,
    };
  }

  // ── Alertas de vencimiento EMO (HU-11) ────────────────────────────────────

  async getAlertas() {
    console.log('[SIGMA:Personal] Consultando alertas de vencimiento');

    return this.db
      .select({
        alertaId: alertasEmo.id,
        tipoEntidad: alertasEmo.tipoEntidad,
        entidadId: alertasEmo.entidadId,
        diasAnticipacion: alertasEmo.diasAnticipacion,
        enviadaEn: alertasEmo.enviadaEn,
        leida: alertasEmo.leida,
        createdAt: alertasEmo.createdAt,
        personalId: personal.id,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        dni: personal.dni,
        cargo: personal.cargo,
        fechaVencimiento: emos.fechaVencimiento,
        estadoAptitud: emos.estadoAptitud,
      })
      .from(alertasEmo)
      .innerJoin(personal, eq(alertasEmo.personalId, personal.id))
      .innerJoin(emos, eq(alertasEmo.entidadId, emos.id))
      .orderBy(desc(alertasEmo.createdAt));
  }

  // ── Detalle completo de un trabajador (para modal/drawer) ─────────────────

  async findOne(id: string) {
    const [persona] = await this.db
      .select({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        cargo: personal.cargo,
        disponibilidad: personal.disponibilidad,
        diasDescansoAcumulados: personal.diasDescansoAcumulados,
        saldoVacaciones: personal.saldoVacaciones,
        fechaRetornoEstimada: personal.fechaRetornoEstimada,
        activo: personal.activo,
        createdAt: personal.createdAt,
        sedeId: personal.sedeId,
        sedeNombre: sedesMineras.nombre,
        sedeUbicacion: sedesMineras.ubicacion,
      })
      .from(personal)
      .leftJoin(sedesMineras, eq(personal.sedeId, sedesMineras.id))
      .where(eq(personal.id, id))
      .limit(1);

    if (!persona) throw new NotFoundException(`Trabajador con ID ${id} no encontrado.`);

    const [ultimoEmo] = await this.db
      .select({
        emoId: emos.id,
        fechaEmision: emos.fechaEmision,
        fechaVencimiento: emos.fechaVencimiento,
        estadoAptitud: emos.estadoAptitud,
        restricciones: emos.restricciones,
        vigente: emos.vigente,
      })
      .from(emos)
      .where(eq(emos.personalId, id))
      .orderBy(desc(emos.fechaVencimiento))
      .limit(1);

    const [asignacion] = await this.db
      .select({
        proyectoId: proyectoPersonal.proyectoId,
        proyectoNombre: proyectos.nombre,
        proyectoCodigo: proyectos.codigo,
        proyectoEstado: proyectos.estado,
        proyectoFechaInicio: proyectos.fechaInicio,
        proyectoFechaFin: proyectos.fechaFin,
        tipoServicio: proyectos.tipoServicio,
        rolEnProyecto: proyectoPersonal.rolEnProyecto,
        fechaAsignacion: proyectoPersonal.fechaAsignacion,
        clienteNombre: clientes.razonSocial,
      })
      .from(proyectoPersonal)
      .innerJoin(proyectos, eq(proyectoPersonal.proyectoId, proyectos.id))
      .leftJoin(clientes, eq(proyectos.clienteId, clientes.id))
      .where(and(
        eq(proyectoPersonal.personalId, id),
        isNull(proyectoPersonal.fechaDesasignacion),
      ))
      .limit(1);

    const emo = ultimoEmo
      ? {
          ...ultimoEmo,
          estadoEmo: this.calcularEstadoEmo(ultimoEmo.fechaVencimiento),
          diasParaVencer: this.calcularDiasParaVencer(ultimoEmo.fechaVencimiento),
        }
      : null;

    return {
      ...persona,
      emo,
      proyecto: asignacion ?? null,
    };
  }
}
