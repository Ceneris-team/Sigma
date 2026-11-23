import { Inject, Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../../db/schema';
import { gasUmbrales } from '../../../db/schema/monitoreo';
import { DB } from '../../../db/tokens';
import { iso, rangoFechas } from '../analisis-datos-valores';
import type { ProgramaPeticion } from '../programa-peticion';
import { AnalisisDatosUmbrales, mapUmbral } from './analisis-datos-umbrales';
import type {
  CambioConfiguracionGas,
  CambioUmbral,
  DerivaCeroSerie,
  GuardarUmbralInput,
  Umbral,
} from '../analisis-datos.contrato';

/**
 * Umbrales (HT-09): los límites vigentes de cada gas, su historial y auditoría
 * (`analisis-datos-umbrales.ts`), y la deriva de cero que se mide con la
 * tolerancia configurada. Cuándo una lectura cruza un límite vive en
 * `analisis-datos-cruce.ts`, que comparten la serie, las jornadas y la
 * importación.
 */
@Injectable()
export class UmbralesGasesService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  private configuracion(programa: ProgramaPeticion): AnalisisDatosUmbrales {
    return new AnalisisDatosUmbrales(this.db, programa);
  }

  async listar(programaId: string): Promise<Umbral[]> {
    const filas = await this.db
      .select()
      .from(gasUmbrales)
      .where(eq(gasUmbrales.programaId, programaId))
      .orderBy(gasUmbrales.gas);
    return filas.map(mapUmbral);
  }

  guardarUmbral(
    programa: ProgramaPeticion,
    gas: string,
    input: GuardarUmbralInput,
    usuarioId: string | null,
    ip: string | null,
  ): Promise<Umbral> {
    return this.configuracion(programa).guardarUmbral(
      gas,
      input,
      usuarioId,
      ip,
    );
  }

  historialUmbral(
    programa: ProgramaPeticion,
    gas: string,
  ): Promise<CambioUmbral[]> {
    return this.configuracion(programa).historialUmbral(gas);
  }

  /** HU-12: historial de configuración de todos los gases del espacio. */
  historialConfiguracion(
    programa: ProgramaPeticion,
  ): Promise<CambioConfiguracionGas[]> {
    return this.configuracion(programa).historialConfiguracion();
  }

  /**
   * HU-12: deriva de cero de cada equipo y gas en el rango. Un sensor de gas
   * no mide menos de cero: una lectura bajo -tolerancia del gas es el cero
   * corrido, no gas. `negativas` cuenta todas las lecturas bajo cero para que
   * se vea cuántas deja fuera la tolerancia configurada.
   */
  async derivaCero(
    programa: ProgramaPeticion,
    params: { desde?: string; hasta?: string },
  ): Promise<DerivaCeroSerie[]> {
    const programaId = await programa();
    const { desde, hastaExcl } = rangoFechas(params.desde, params.hasta);
    const filas = await this.db.execute<{
      equipo: string;
      gas: string;
      unidad: string;
      tolerancia: number;
      lecturas: number;
      negativas: number;
      con_deriva: number;
      minimo: number | null;
      minimo_hora: unknown;
    }>(sql`
      SELECT l.equipo, l.gas,
             MODE() WITHIN GROUP (ORDER BY l.unidad) AS unidad,
             COALESCE(u.tolerancia_deriva, 0)::float8 AS tolerancia,
             COUNT(*)::int AS lecturas,
             COUNT(*) FILTER (WHERE l.valor < 0)::int AS negativas,
             COUNT(*) FILTER (WHERE l.valor < -COALESCE(u.tolerancia_deriva, 0))::int AS con_deriva,
             MIN(l.valor)::float8 AS minimo,
             to_char((ARRAY_AGG(l.fecha_local ORDER BY l.valor, l.fecha_local))[1], 'YYYY-MM-DD"T"HH24:MI:SS') AS minimo_hora
      FROM gas_lecturas l
      LEFT JOIN gas_umbrales u ON u.programa_id = l.programa_id AND u.gas = l.gas
      WHERE l.programa_id = ${programaId}
        AND NOT l.es_prueba
        AND (${desde}::timestamp IS NULL OR l.fecha_local >= ${desde}::timestamp)
        AND (${hastaExcl}::timestamp IS NULL OR l.fecha_local < ${hastaExcl}::timestamp)
      GROUP BY l.equipo, l.gas, u.tolerancia_deriva
      ORDER BY con_deriva DESC, l.equipo, l.gas
    `);
    return filas.map((f) => ({
      equipo: f.equipo,
      gas: f.gas,
      unidad: f.unidad,
      tolerancia: Number(f.tolerancia),
      lecturas: f.lecturas,
      negativas: f.negativas,
      conDeriva: f.con_deriva,
      minimo:
        f.minimo === null
          ? null
          : { valor: Number(f.minimo), hora: iso(f.minimo_hora) },
    }));
  }
}
