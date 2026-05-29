import { Inject, Injectable } from '@nestjs/common';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { and, desc, eq, gte, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm';
import { format } from 'date-fns';
import * as schema from '../../db/schema';
import { personal } from '../../db/schema/auth';
import { ausencias } from '../../db/schema/personal';
import { proyectoPersonal, proyectos } from '../../db/schema/proyectos';
import { DB } from '../../db/tokens';

/** HU-10 — Contadores del panel de control */
export interface ControlAusenciasHu10Response {
  totalPersonal: number;
  ausenciasHoy: number;
  impactoCriticoProyectos: number;
}

/** HU-10 — Fila del registro reciente */
export interface RegistroAusenciaHu10Item {
  id: string;
  personalId: string;
  monitoristaNombre: string;
  tipo: string;
  tipoLabel: string;
  estado: string;
  estadoLabel: string;
  impacto: 'ALTA' | 'Ninguno';
  fuente: 'manual' | 'sync_rrhh';
  fechaInicio: string;
  fechaFin: string;
  documentoRespaldoUrl: string | null;
  documentoRespaldoNombre: string | null;
  createdAt: string;
  /** Total de ausencias no rechazadas del monitorista (faltas acumuladas) */
  faltasAcumuladas: number;
  /** Proyectos activos asignados; prioriza los que solapan con el rango de la ausencia */
  proyectos: Array<{ codigo: string; nombre: string }>;
}

/** HU-10 — Una falta en el historial del monitorista (sin contador) */
export interface HistorialFaltaHu10Item {
  id: string;
  tipo: string;
  tipoLabel: string;
  estado: string;
  estadoLabel: string;
  fuente: 'manual' | 'sync_rrhh';
  fechaInicio: string;
  fechaFin: string;
  proyectos: Array<{ codigo: string; nombre: string }>;
  createdAt: string;
}

export interface HistorialFaltasHu10Response {
  personalId: string;
  monitoristaNombre: string;
  faltas: HistorialFaltaHu10Item[];
}

@Injectable()
export class AusenciasHu10PanelService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  // HU-10: métricas del panel superior
  async getControlPanel(): Promise<ControlAusenciasHu10Response> {
    const hoy = format(new Date(), 'yyyy-MM-dd');

    const [totalRow] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(personal)
      .where(eq(personal.activo, true));

    const ausenciasHoyRows = await this.db
      .select({ id: ausencias.id, personalId: ausencias.personalId })
      .from(ausencias)
      .where(
        and(
          lte(ausencias.fechaInicio, hoy),
          gte(ausencias.fechaFin, hoy),
          ne(ausencias.estado, 'rechazada'),
        ),
      );

    let proyectosCriticos = 0;
    const vistos = new Set<string>();

    for (const a of ausenciasHoyRows) {
      const afectados = await this._proyectosActivosSolapados(
        a.personalId,
        hoy,
        hoy,
      );
      for (const pid of afectados) {
        if (!vistos.has(pid)) {
          vistos.add(pid);
          proyectosCriticos++;
        }
      }
    }

    return {
      totalPersonal: totalRow?.total ?? 0,
      ausenciasHoy: ausenciasHoyRows.length,
      impactoCriticoProyectos: proyectosCriticos,
    };
  }

  // HU-10: tabla de registro reciente (un monitorista = una fila, la ausencia más reciente)
  async getRegistroReciente(limit = 20): Promise<RegistroAusenciaHu10Item[]> {
    const rowsRecientes = await this.db
      .select({
        id: ausencias.id,
        personalId: ausencias.personalId,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        tipo: ausencias.tipo,
        estado: ausencias.estado,
        fuente: ausencias.fuente,
        fechaInicio: ausencias.fechaInicio,
        fechaFin: ausencias.fechaFin,
        documentoRespaldoUrl: ausencias.documentoRespaldoUrl,
        documentoRespaldoNombre: ausencias.documentoRespaldoNombre,
        createdAt: ausencias.createdAt,
      })
      .from(ausencias)
      .innerJoin(personal, eq(ausencias.personalId, personal.id))
      .orderBy(desc(ausencias.createdAt))
      .limit(limit * 8);

    const vistos = new Set<string>();
    const rows: typeof rowsRecientes = [];
    for (const row of rowsRecientes) {
      if (vistos.has(row.personalId)) continue;
      vistos.add(row.personalId);
      rows.push(row);
      if (rows.length >= limit) break;
    }

    rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const personalIds = rows.map((r) => r.personalId);
    const faltasPorPersonal = new Map<string, number>();

    if (personalIds.length > 0) {
      const conteos = await this.db
        .select({
          personalId: ausencias.personalId,
          total: sql<number>`count(*)::int`,
        })
        .from(ausencias)
        .where(
          and(
            inArray(ausencias.personalId, personalIds),
            ne(ausencias.estado, 'rechazada'),
          ),
        )
        .groupBy(ausencias.personalId);

      for (const c of conteos) {
        faltasPorPersonal.set(c.personalId, c.total);
      }
    }

    const resultado: RegistroAusenciaHu10Item[] = [];

    for (const row of rows) {
      const proyectosSolapados = await this._proyectosActivosSolapadosDetalle(
        row.personalId,
        row.fechaInicio,
        row.fechaFin,
      );
      const proyectosDetalle =
        proyectosSolapados.length > 0
          ? proyectosSolapados
          : await this._proyectosAsignacionActivaDetalle(row.personalId);
      const impactoAlto =
        row.estado === 'aprobada' && proyectosSolapados.length > 0;

      resultado.push({
        id: row.id,
        personalId: row.personalId,
        monitoristaNombre: `${row.nombres} ${row.apellidos}`,
        tipo: row.tipo,
        tipoLabel: this._tipoLabel(row.tipo),
        estado: row.estado,
        estadoLabel: this._estadoLabel(row.estado),
        impacto: impactoAlto ? 'ALTA' : 'Ninguno',
        fuente: row.fuente,
        fechaInicio: row.fechaInicio,
        fechaFin: row.fechaFin,
        documentoRespaldoUrl: row.documentoRespaldoUrl,
        documentoRespaldoNombre: row.documentoRespaldoNombre,
        createdAt: row.createdAt,
        faltasAcumuladas: faltasPorPersonal.get(row.personalId) ?? 1,
        proyectos: proyectosDetalle,
      });
    }

    return resultado;
  }

  // HU-10: historial completo de faltas de un monitorista
  async getHistorialFaltas(personalId: string): Promise<HistorialFaltasHu10Response> {
    const [trabajador] = await this.db
      .select({
        nombres: personal.nombres,
        apellidos: personal.apellidos,
      })
      .from(personal)
      .where(eq(personal.id, personalId))
      .limit(1);

    if (!trabajador) {
      return {
        personalId,
        monitoristaNombre: 'Monitorista',
        faltas: [],
      };
    }

    const rows = await this.db
      .select({
        id: ausencias.id,
        tipo: ausencias.tipo,
        estado: ausencias.estado,
        fuente: ausencias.fuente,
        fechaInicio: ausencias.fechaInicio,
        fechaFin: ausencias.fechaFin,
        createdAt: ausencias.createdAt,
      })
      .from(ausencias)
      .where(
        and(eq(ausencias.personalId, personalId), ne(ausencias.estado, 'rechazada')),
      )
      .orderBy(desc(ausencias.createdAt));

    const faltas: HistorialFaltaHu10Item[] = [];

    for (const row of rows) {
      const proyectosSolapados = await this._proyectosActivosSolapadosDetalle(
        personalId,
        row.fechaInicio,
        row.fechaFin,
      );
      const proyectosDetalle =
        proyectosSolapados.length > 0
          ? proyectosSolapados
          : await this._proyectosAsignacionActivaDetalle(personalId);

      faltas.push({
        id: row.id,
        tipo: row.tipo,
        tipoLabel: this._tipoLabel(row.tipo),
        estado: row.estado,
        estadoLabel: this._estadoLabel(row.estado),
        fuente: row.fuente,
        fechaInicio: row.fechaInicio,
        fechaFin: row.fechaFin,
        proyectos: proyectosDetalle,
        createdAt: row.createdAt,
      });
    }

    return {
      personalId,
      monitoristaNombre: `${trabajador.nombres} ${trabajador.apellidos}`,
      faltas,
    };
  }

  // HU-10: proyectos activos que solapan con el rango de la ausencia
  private async _proyectosActivosSolapados(
    personalId: string,
    fechaInicio: string,
    fechaFin: string,
  ): Promise<string[]> {
    const rows = await this._proyectosActivosSolapadosDetalle(
      personalId,
      fechaInicio,
      fechaFin,
    );
    return rows.map((r) => r.codigo);
  }

  /** Proyectos activos asignados al monitorista (sin filtrar por fechas de ausencia). */
  private async _proyectosAsignacionActivaDetalle(
    personalId: string,
  ): Promise<Array<{ codigo: string; nombre: string }>> {
    const rows = await this.db
      .select({
        codigo: proyectos.codigo,
        nombre: proyectos.nombre,
      })
      .from(proyectoPersonal)
      .innerJoin(proyectos, eq(proyectoPersonal.proyectoId, proyectos.id))
      .where(
        and(
          eq(proyectoPersonal.personalId, personalId),
          isNull(proyectoPersonal.fechaDesasignacion),
          eq(proyectos.estado, 'activo'),
        ),
      )
      .orderBy(proyectos.codigo);

    return rows.map((r) => ({
      codigo: r.codigo ?? 'SIN-CODIGO',
      nombre: r.nombre,
    }));
  }

  private async _proyectosActivosSolapadosDetalle(
    personalId: string,
    fechaInicio: string,
    fechaFin: string,
  ): Promise<Array<{ codigo: string; nombre: string }>> {
    const rows = await this.db
      .select({
        codigo: proyectos.codigo,
        nombre: proyectos.nombre,
      })
      .from(proyectoPersonal)
      .innerJoin(proyectos, eq(proyectoPersonal.proyectoId, proyectos.id))
      .where(
        and(
          eq(proyectoPersonal.personalId, personalId),
          isNull(proyectoPersonal.fechaDesasignacion),
          eq(proyectos.estado, 'activo'),
          lte(proyectos.fechaInicio, fechaFin),
          gte(proyectos.fechaFin, fechaInicio),
          lte(proyectoPersonal.fechaAsignacion, fechaFin),
          or(
            isNull(proyectoPersonal.fechaDesasignacion),
            gte(proyectoPersonal.fechaDesasignacion, fechaInicio),
          ),
        ),
      )
      .orderBy(proyectos.codigo);

    return rows.map((r) => ({
      codigo: r.codigo ?? 'SIN-CODIGO',
      nombre: r.nombre,
    }));
  }

  private _tipoLabel(tipo: string): string {
    const map: Record<string, string> = {
      permiso: 'Permiso personal',
      vacaciones: 'Vacaciones',
      enfermedad: 'Enfermedad',
      emergencia: 'Emergencia',
    };
    return map[tipo] ?? tipo;
  }

  private _estadoLabel(estado: string): string {
    if (estado === 'aprobada') return 'Validado';
    if (
      estado === 'pendiente_rrhh' ||
      estado === 'pendiente' ||
      estado === 'aprobado_lider'
    ) {
      return 'Pendiente RRHH';
    }
    if (estado === 'rechazada') return 'Rechazado';
    return estado;
  }
}
