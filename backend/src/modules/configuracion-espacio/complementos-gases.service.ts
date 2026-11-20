import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq, inArray, isNotNull, or, sql, type SQL } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { comoPlataforma } from '../../db/contexto-rls';
import * as schema from '../../db/schema';
import { DB } from '../../db/tokens';

const { complementosGases, organizaciones, programas } = schema;
type Database = PostgresJsDatabase<typeof schema>;
type Transaccion = Parameters<Parameters<Database['transaction']>[0]>[0];

export const MODULO_GASES = 'analisis_datos';

export type DuracionPruebaGases = 14 | 30;
export type AccesoGases = 'sin_acceso' | 'completo' | 'solo_lectura';

function planesConGases(): Set<string> {
  return new Set(
    (process.env.PLANES_CON_GASES ?? '')
      .split(',')
      .map((plan) => plan.trim())
      .filter(Boolean),
  );
}

function resolverAcceso(
  incluidoEnPlan: boolean,
  fila: {
    contratadoEn: string | null;
    pruebaVigente: boolean;
    canceladoEn: string | null;
  },
): AccesoGases {
  if (incluidoEnPlan) return 'completo';
  if (fila.canceladoEn) return 'solo_lectura';
  return fila.contratadoEn || fila.pruebaVigente ? 'completo' : 'sin_acceso';
}

@Injectable()
export class ComplementosGasesService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async estado(codigo: string) {
    return comoPlataforma(
      'owner: estado del complemento de gases',
      async () => {
        const [fila] = await this.consultarEspacios(
          eq(programas.codigo, codigo.toUpperCase()),
        );
        if (!fila) throw new NotFoundException('Espacio no encontrado.');
        const incluidoEnPlan = planesConGases().has(fila.plan);
        return {
          incluidoEnPlan,
          contratadoEn: fila.contratadoEn,
          pruebaHasta: fila.pruebaHasta,
          pruebaVigente: fila.pruebaVigente,
          canceladoEn: fila.canceladoEn,
          acceso: resolverAcceso(incluidoEnPlan, fila),
        };
      },
    );
  }

  async espaciosHabilitados(ids: string[]): Promise<Set<string>> {
    const accesos = await this.accesosPorEspacio(ids);
    return new Set(
      [...accesos]
        .filter(([, acceso]) => acceso !== 'sin_acceso')
        .map(([id]) => id),
    );
  }

  async accesosPorEspacio(ids: string[]): Promise<Map<string, AccesoGases>> {
    if (!ids.length) return new Map();
    const filas = await this.consultarEspacios(inArray(programas.id, ids));
    const planes = planesConGases();
    return new Map(
      filas.map((fila) => [
        fila.id,
        resolverAcceso(planes.has(fila.plan), fila),
      ]),
    );
  }

  private consultarEspacios(filtro: SQL) {
    return this.db
      .select({
        id: programas.id,
        plan: organizaciones.plan,
        contratadoEn: complementosGases.contratadoEn,
        pruebaHasta: complementosGases.pruebaHasta,
        canceladoEn: complementosGases.canceladoEn,
        pruebaVigente: sql<boolean>`${complementosGases.canceladoEn} IS NULL
          AND ${complementosGases.contratadoEn} IS NULL
          AND coalesce(${complementosGases.pruebaHasta} > now(), false)`,
      })
      .from(programas)
      .innerJoin(organizaciones, eq(organizaciones.id, programas.tenantId))
      .leftJoin(
        complementosGases,
        eq(complementosGases.programaId, programas.id),
      )
      .where(filtro);
  }

  contratar(codigo: string) {
    return comoPlataforma('owner: contratación del complemento de gases', () =>
      this.db.transaction(async (tx) => {
        const programa = await this.bloquearEspacioSinGasesEnPlan(tx, codigo);

        const [complemento] = await tx
          .insert(complementosGases)
          .values({
            programaId: programa.id,
            tenantId: programa.tenantId,
            contratadoEn: sql`now()`,
          })
          .onConflictDoUpdate({
            target: complementosGases.programaId,
            set: {
              contratadoEn: sql`CASE WHEN ${complementosGases.canceladoEn} IS NOT NULL
                THEN now() ELSE coalesce(${complementosGases.contratadoEn}, now()) END`,
              canceladoEn: null,
            },
          })
          .returning();
        return complemento;
      }),
    );
  }

  iniciarPrueba(codigo: string, dias: DuracionPruebaGases) {
    return comoPlataforma('owner: prueba del complemento de gases', () =>
      this.db.transaction(async (tx) => {
        const programa = await this.bloquearEspacioSinGasesEnPlan(tx, codigo);

        const [complemento] = await tx
          .insert(complementosGases)
          .values({
            programaId: programa.id,
            tenantId: programa.tenantId,
            pruebaHasta: sql`now() + ${dias} * interval '24 hours'`,
          })
          .onConflictDoNothing({ target: complementosGases.programaId })
          .returning();
        if (!complemento) {
          throw new ConflictException(
            'El espacio ya tiene el complemento o ya usó su prueba.',
          );
        }
        return complemento;
      }),
    );
  }

  cancelar(codigo: string) {
    return comoPlataforma('owner: cancelación del complemento de gases', () =>
      this.db.transaction(async (tx) => {
        const programa = await this.bloquearEspacio(tx, codigo);
        const [complemento] = await tx
          .update(complementosGases)
          .set({
            canceladoEn: sql`coalesce(${complementosGases.canceladoEn}, now())`,
          })
          .where(
            and(
              eq(complementosGases.programaId, programa.id),
              or(
                isNotNull(complementosGases.canceladoEn),
                isNotNull(complementosGases.contratadoEn),
                sql`${complementosGases.pruebaHasta} > now()`,
              ),
            ),
          )
          .returning();
        if (!complemento)
          throw new ConflictException(
            'El espacio no tiene un complemento o prueba vigente.',
          );
        return complemento;
      }),
    );
  }

  private async bloquearEspacioSinGasesEnPlan(tx: Transaccion, codigo: string) {
    const programa = await this.bloquearEspacio(tx, codigo);
    if (planesConGases().has(programa.plan)) {
      throw new ConflictException('El plan del espacio ya incluye gases.');
    }
    return programa;
  }

  private async bloquearEspacio(tx: Transaccion, codigo: string) {
    const [programa] = await tx
      .select({
        id: programas.id,
        tenantId: programas.tenantId,
        plan: organizaciones.plan,
      })
      .from(programas)
      .innerJoin(organizaciones, eq(organizaciones.id, programas.tenantId))
      .where(eq(programas.codigo, codigo.toUpperCase()))
      .for('share');
    if (!programa) throw new NotFoundException('Espacio no encontrado.');
    return programa;
  }
}
