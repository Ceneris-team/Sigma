import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { and, eq, desc, sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { DB } from '../../db/tokens';
import { programaActual } from '../../common/programa-contexto';
import {
  exigirAdministrarPrograma,
  type Actor,
} from '../../common/acceso-programa';
import {
  aplicarAjustes,
  basePlantilla,
  validarAjustes,
  type AjustesPlantilla,
  type PlantillaResuelta,
  type TipoEntregable,
} from './plantilla.model';

@Injectable()
export class PlantillasEntregablesService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  async programa(codigo: string, actor: Actor) {
    const [p] = await this.db
      .select({ id: sql<string>`id`, nombre: sql<string>`nombre` })
      .from(sql`programas`)
      .where(sql`codigo = ${codigo.toUpperCase()}`)
      .limit(1);
    if (!p) throw new NotFoundException('Espacio no encontrado.');
    exigirAdministrarPrograma(actor, p);
    return p;
  }

  private async comprobarAgente(programaId: string, agenteId: string | null) {
    if (!agenteId) return;
    const [a] = await this.db
      .select({ id: schema.agentesMonitoreo.id })
      .from(schema.agentesMonitoreo)
      .where(
        and(
          eq(schema.agentesMonitoreo.id, agenteId),
          eq(schema.agentesMonitoreo.programaId, programaId),
        ),
      )
      .limit(1);
    if (!a)
      throw new NotFoundException('Agente no encontrado en este espacio.');
  }

  async resolver(
    programaId: string,
    tipo: TipoEntregable,
    agenteId: string | null,
    connection: Pick<PostgresJsDatabase<typeof schema>, 'select'> = this.db,
  ) {
    await this.comprobarAgente(programaId, agenteId);
    const t = schema.plantillasEntregables;
    const rows = await connection
      .select()
      .from(t)
      .where(
        and(
          eq(t.programaId, programaId),
          eq(t.tipo, tipo),
          sql`${t.ambito} IN ('base', ${agenteId ?? 'base'})`,
        ),
      )
      .orderBy(desc(t.version));
    const base = rows.find((r) => r.ambito === 'base');
    const agente = agenteId
      ? rows.find((r) => r.agenteId === agenteId)
      : undefined;
    const configuracionBase = aplicarAjustes(
      basePlantilla(tipo),
      base?.ajustes ?? {},
    );
    const resuelta: PlantillaResuelta = {
      motor: 'sigma-entregables-1',
      tipo,
      programaId,
      agenteId,
      baseId: base?.id ?? null,
      agenteVersionId: agente?.id ?? null,
      versionBase: base?.version ?? 0,
      versionAgente: agente?.version ?? 0,
      revision: `${base?.id ?? 'base-0'}:${agente?.id ?? 'agente-0'}`,
      configuracion: aplicarAjustes(configuracionBase, agente?.ajustes ?? {}),
    };
    return {
      resuelta,
      heredada: agenteId ? configuracionBase : basePlantilla(tipo),
      ajustes: agenteId ? (agente?.ajustes ?? {}) : (base?.ajustes ?? {}),
    };
  }

  async actual(
    tipo: TipoEntregable,
    agenteId: string,
  ): Promise<PlantillaResuelta> {
    const ctx = programaActual();
    if (!ctx)
      throw new BadRequestException(
        'Seleccione un espacio antes de emitir el documento.',
      );
    return (await this.resolver(ctx.id, tipo, agenteId)).resuelta;
  }

  /** Un PDF histórico que se vuelve a renderizar conserva el formato de código v0. */
  async inicial(
    tipo: TipoEntregable,
    agenteId: string,
  ): Promise<PlantillaResuelta> {
    const actual = await this.actual(tipo, agenteId);
    return {
      ...actual,
      baseId: null,
      agenteVersionId: null,
      versionBase: 0,
      versionAgente: 0,
      revision: 'base-0:agente-0',
      configuracion: basePlantilla(tipo),
    };
  }

  async guardar(
    programaId: string,
    tipo: TipoEntregable,
    agenteId: string | null,
    ajustes: AjustesPlantilla,
    revision: string,
    actorId: string,
  ) {
    validarAjustes(ajustes);
    await this.comprobarAgente(programaId, agenteId);
    const [p] = await this.db
      .select({ tenantId: sql<string>`tenant_id` })
      .from(sql`programas`)
      .where(sql`id = ${programaId}`)
      .limit(1);
    if (!p) throw new NotFoundException('Espacio no encontrado.');
    return this.db.transaction(async (tx) => {
      // Base y agentes del mismo tipo comparten lock: protege herencia y revisión esperada.
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${`plantilla:${programaId}:${tipo}`}, 0))`,
      );
      const anterior = await this.resolver(programaId, tipo, agenteId, tx);
      if (anterior.resuelta.revision !== revision)
        throw new ConflictException(
          'La plantilla o su base cambió. Recargue antes de guardar para no sobrescribir cambios.',
        );
      await tx.insert(schema.plantillasEntregables).values({
        tenantId: p.tenantId,
        programaId,
        agenteId,
        ambito: agenteId ?? 'base',
        tipo,
        version:
          (agenteId
            ? anterior.resuelta.versionAgente
            : anterior.resuelta.versionBase) + 1,
        ajustes,
        creadoPor: actorId,
      });
      return this.resolver(programaId, tipo, agenteId, tx);
    });
  }

  async historial(
    programaId: string,
    tipo: TipoEntregable,
    agenteId: string | null,
  ) {
    await this.comprobarAgente(programaId, agenteId);
    const t = schema.plantillasEntregables;
    return this.db
      .select()
      .from(t)
      .where(
        and(
          eq(t.programaId, programaId),
          eq(t.tipo, tipo),
          eq(t.ambito, agenteId ?? 'base'),
        ),
      )
      .orderBy(desc(t.version))
      .limit(100);
  }
}
