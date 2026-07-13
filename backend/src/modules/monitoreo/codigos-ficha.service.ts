import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { asc, eq, sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { contadoresCodigoFicha } from '../../db/schema/monitoreo';
import { proyectos } from '../../db/schema/proyectos';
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
}
