import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../../db/schema';
import { DB } from '../../../db/tokens';
import { iso, rangoFechas } from '../analisis-datos-valores';
import type { ProgramaPeticion } from '../programa-peticion';
import { sqlFueraDeLimites } from '../umbrales/analisis-datos-cruce';
import { consultarSerie } from './analisis-datos-serie';
import { ExposicionGasesService } from './exposicion.service';
import type { EstadoGas, ParamsSerie, Serie } from '../analisis-datos.contrato';

/**
 * Lo que la exposición lee de la base (HT-09): las lecturas de la serie, el
 * umbral, las justificaciones y la procedencia, y el estado por gas de un
 * equipo. El cálculo vive en `ExposicionGasesService`, que no toca la base.
 */
@Injectable()
export class ExposicionRepositorio {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly calculo: ExposicionGasesService = new ExposicionGasesService(),
  ) {}

  async serie(programa: ProgramaPeticion, params: ParamsSerie): Promise<Serie> {
    return consultarSerie(this.db, await programa(), params, this.calculo);
  }

  async estadoGases(
    programa: ProgramaPeticion,
    params: { equipo: string; desde?: string; hasta?: string },
  ): Promise<EstadoGas[]> {
    const programaId = await programa();
    const equipo = params.equipo.trim();
    const { desde, hastaExcl } = rangoFechas(params.desde, params.hasta);

    const filas = await this.db.execute<{
      gas: string;
      unidad: string;
      horas_con_datos: number;
      horas_fuera: number;
      pico_valor: string | number | null;
      pico_hora: unknown;
      min_valor: string | number | null;
      min_hora: unknown;
    }>(sql`
      WITH horas AS (
        SELECT gas, unidad,
               date_trunc('hour', fecha_local) AS hora,
               MIN(valor) AS minimo,
               MAX(valor) AS maximo
        FROM gas_lecturas
        WHERE programa_id = ${programaId}
          AND equipo = ${equipo}
          AND NOT es_prueba
          AND (${desde}::timestamp IS NULL OR fecha_local >= ${desde}::timestamp)
          AND (${hastaExcl}::timestamp IS NULL OR fecha_local < ${hastaExcl}::timestamp)
        GROUP BY gas, unidad, date_trunc('hour', fecha_local)
      ),
      umbrales AS (
        SELECT gas, limite_inferior, limite_superior
        FROM gas_umbrales
        WHERE programa_id = ${programaId}
      ),
      con_estado AS (
        SELECT h.gas, h.unidad, h.hora, h.minimo, h.maximo,
               COALESCE(${sqlFueraDeLimites(sql`h.minimo`, sql`h.maximo`, sql`u.limite_inferior`, sql`u.limite_superior`)}, false) AS fuera
        FROM horas h
        LEFT JOIN umbrales u USING (gas)
      ),
      picos AS (
        SELECT gas,
               MIN(valor) AS min_valor,
               (ARRAY_AGG(fecha_local ORDER BY valor ASC, fecha_local))[1] AS min_hora,
               MAX(valor) AS max_valor,
               (ARRAY_AGG(fecha_local ORDER BY valor DESC, fecha_local))[1] AS max_hora
        FROM gas_lecturas
        WHERE programa_id = ${programaId}
          AND equipo = ${equipo}
          AND NOT es_prueba
          AND (${desde}::timestamp IS NULL OR fecha_local >= ${desde}::timestamp)
          AND (${hastaExcl}::timestamp IS NULL OR fecha_local < ${hastaExcl}::timestamp)
        GROUP BY gas
      )
      SELECT ce.gas, ce.unidad,
             COUNT(*)::int AS horas_con_datos,
             COUNT(*) FILTER (WHERE ce.fuera)::int AS horas_fuera,
             p.max_valor AS pico_valor, p.max_hora AS pico_hora,
             p.min_valor AS min_valor, p.min_hora AS min_hora
      FROM con_estado ce
      LEFT JOIN picos p USING (gas)
      GROUP BY ce.gas, ce.unidad, p.max_valor, p.max_hora, p.min_valor, p.min_hora
      ORDER BY ce.gas
    `);

    return filas.map((f) => ({
      gas: f.gas,
      unidad: f.unidad,
      horasConDatos: f.horas_con_datos,
      horasFuera: f.horas_fuera,
      pico:
        f.pico_valor !== null
          ? { valor: Number(f.pico_valor), hora: iso(f.pico_hora) }
          : null,
      minimo:
        f.min_valor !== null
          ? { valor: Number(f.min_valor), hora: iso(f.min_hora) }
          : null,
    }));
  }
}
