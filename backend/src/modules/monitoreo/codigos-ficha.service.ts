import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { contadoresCodigoFicha } from '../../db/schema/monitoreo';
import { proyectos } from '../../db/schema/proyectos';
import { DB } from '../../db/tokens';
import {
  SIGLAS_AGENTE_HIGIENE,
  siglaFallback,
} from './siglas-agentes.constants';

/**
 * Genera el código de evaluación de fichas de campo, de forma centralizada y
 * a salvo de condiciones de carrera (contador atómico vía INSERT ... ON CONFLICT).
 * Formato: {CODIGO_PROYECTO}-{SIGLA_AGENTE}-{CORRELATIVO_4_DIGITOS}-{AÑO}
 */
@Injectable()
export class CodigosFichaService {
  private readonly logger = new Logger(CodigosFichaService.name);

  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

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

    let sigla = SIGLAS_AGENTE_HIGIENE[agenteNombre];
    if (!sigla) {
      sigla = siglaFallback(agenteNombre);
      this.logger.warn(
        `Agente "${agenteNombre}" sin sigla configurada en SIGLAS_AGENTE_HIGIENE; usando respaldo "${sigla}".`,
      );
    }
    const siglaFinal = subtipo ? `${sigla}-${subtipo}` : sigla;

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

    const anio = new Date().getFullYear();
    const proyectoCodigo = proy.codigo ?? 'SM';
    return `${proyectoCodigo}-${siglaFinal}-${String(contador).padStart(4, '0')}-${anio}`;
  }
}
