import { Inject, Injectable } from '@nestjs/common';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { and, desc, eq, gte, isNull, lte, ne, sql } from 'drizzle-orm';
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

  // HU-10: tabla de registro reciente
  async getRegistroReciente(limit = 20): Promise<RegistroAusenciaHu10Item[]> {
    const rows = await this.db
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
      .limit(limit);

    const resultado: RegistroAusenciaHu10Item[] = [];

    for (const row of rows) {
      const proyectosAfectados = await this._proyectosActivosSolapados(
        row.personalId,
        row.fechaInicio,
        row.fechaFin,
      );
      const impactoAlto =
        row.estado === 'aprobada' && proyectosAfectados.length > 0;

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
      });
    }

    return resultado;
  }

  // HU-10: proyectos activos que solapan con el rango de la ausencia
  private async _proyectosActivosSolapados(
    personalId: string,
    fechaInicio: string,
    fechaFin: string,
  ): Promise<string[]> {
    const rows = await this.db
      .select({ proyectoId: proyectos.id })
      .from(proyectoPersonal)
      .innerJoin(proyectos, eq(proyectoPersonal.proyectoId, proyectos.id))
      .where(
        and(
          eq(proyectoPersonal.personalId, personalId),
          isNull(proyectoPersonal.fechaDesasignacion),
          eq(proyectos.estado, 'activo'),
          lte(proyectos.fechaInicio, fechaFin),
          gte(proyectos.fechaFin, fechaInicio),
        ),
      );

    return rows.map((r) => r.proyectoId);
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
