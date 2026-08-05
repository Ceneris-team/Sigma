import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { contadoresCodigoFicha, fichasMonitoreo } from '../../db/schema/monitoreo';
import { proyectos } from '../../db/schema/proyectos';
import { personal } from '../../db/schema/auth';
import { DB } from '../../db/tokens';
import { numeroAgente } from '../cadenas-custodia/codigo-informe.constants';

@Injectable()
export class CodigosFichaService {
  private readonly logger = new Logger(CodigosFichaService.name);

  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  /**
   * Número de proyecto (2 dígitos) según el orden de creación de los proyectos.
   * El primer proyecto creado es 01, el segundo 02, etc.
   */
  async numeroProyecto(proyectoId: string): Promise<string> {
    const todos = await this.db
      .select({ id: proyectos.id })
      .from(proyectos)
      .orderBy(asc(proyectos.createdAt));

    const indice = todos.findIndex((p) => p.id === proyectoId);
    const posicion = indice >= 0 ? indice + 1 : 1;
    return String(posicion).padStart(2, '0');
  }

  async generarCodigo(
    proyectoId: string,
    agenteId: string,
    agenteNombre: string,
    subtipo = '',
  ): Promise<string> {
    const [proy] = await this.db
      .select({ codigo: proyectos.codigo })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);
    if (!proy) throw new NotFoundException('Proyecto no encontrado');

    const [{ contador }] = await this.db
      .insert(contadoresCodigoFicha)
      .values({ proyectoId, agenteId, subtipo, contador: 1 })
      .onConflictDoUpdate({
        target: [
          contadoresCodigoFicha.proyectoId,
          contadoresCodigoFicha.agenteId,
          contadoresCodigoFicha.subtipo,
        ],
        set: {
          contador: sql`${contadoresCodigoFicha.contador} + 1`,
          actualizadoEn: sql`now()`,
        },
      })
      .returning({ contador: contadoresCodigoFicha.contador });

    const numProy = await this.numeroProyecto(proyectoId);
    const numAgente = numeroAgente(agenteNombre);
    const yy = String(new Date().getFullYear()).slice(-2);
    const correlativo = String(contador).padStart(3, '0');

    if (subtipo) {
      return `GLO.SM.${numProy}-${numAgente}-${yy}-${subtipo}-${correlativo}`;
    }
    return `GLO.SM.${numProy}-${numAgente}-${yy}-${correlativo}`;
  }

  /**
   * Código de cadena de Cerro Verde: `{DD.MM}_{prefijo}-{correlativo del día}_{superintendencia}_{puesto}_{código SAP del colaborador}`.
   * El correlativo se cuenta sobre las fichas ya guardadas ese mismo día para
   * el proyecto/agente (no un contador persistente): reinicia solo cada día.
   * Compartido por todos los agentes de Cerro Verde (Dosimetría, Vibración,
   * familia de Polvo) — el prefijo es lo único que cambia entre ellos.
   */
  async generarCodigoCadenaCerroVerde(
    proyectoId: string,
    agenteId: string,
    prefijo: string,
    datos?: {
      superintendencia?: string | null;
      puestoTrabajo?: string | null;
      personalId?: string | null;
      fechaCampo?: string | null;
    },
  ): Promise<string> {
    const fechaCampo = datos?.fechaCampo ?? new Date().toISOString().slice(0, 10);
    const [, mes, dia] = fechaCampo.split('-');
    const fechaCodigo = `${dia}.${mes}`;

    const [{ total }] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(fichasMonitoreo)
      .where(
        and(
          eq(fichasMonitoreo.proyectoId, proyectoId),
          eq(fichasMonitoreo.agenteId, agenteId),
          eq(fichasMonitoreo.fechaCampo, fechaCampo),
        ),
      );
    const correlativo = String((total ?? 0) + 1).padStart(2, '0');

    let codigoSap = 'SINSAP';
    if (datos?.personalId) {
      const [p] = await this.db
        .select({ codSap: personal.codSap })
        .from(personal)
        .where(eq(personal.id, datos.personalId))
        .limit(1);
      if (p?.codSap?.trim()) codigoSap = p.codSap.trim();
    }

    const superintendencia = datos?.superintendencia?.trim() || 'SIN-SUPERINTENDENCIA';
    const puesto = datos?.puestoTrabajo?.trim() || 'SIN-PUESTO';

    return `${fechaCodigo}_${prefijo}-${correlativo}_${superintendencia}_${puesto}_${codigoSap}`;
  }
}
