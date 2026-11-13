import {
  pgTable,
  uuid,
  varchar,
  integer,
  jsonb,
  timestamp,
  unique,
  index,
  check,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { programas, agentesMonitoreo } from './proyectos';
import { columnaTenant, indiceTenant, restriccionesTenant } from './tenant';
import type {
  AjustesPlantilla,
  TipoEntregable,
} from '../../modules/plantillas-entregables/plantilla.model';

/** Revisiones append-only. 'base' o UUID del agente como ámbito; nunca se modifica una revisión. */
export const plantillasEntregables = pgTable(
  'plantillas_entregables',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    tenantId: columnaTenant(),
    programaId: uuid('programa_id').notNull(),
    agenteId: uuid('agente_id'),
    ambito: varchar({ length: 36 }).notNull(),
    tipo: varchar({ length: 10 }).$type<TipoEntregable>().notNull(),
    version: integer().notNull(),
    ajustes: jsonb().$type<AjustesPlantilla>().notNull(),
    creadoPor: uuid('creado_por').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    ...restriccionesTenant('plantillas_entregables', t.tenantId, t.id, [
      [t.programaId, programas.id, programas.tenantId],
      [t.agenteId, agentesMonitoreo.id, agentesMonitoreo.tenantId],
    ]),
    indiceTenant('plantillas_entregables', t.tenantId),
    unique('uq_plantilla_revision').on(
      t.programaId,
      t.tipo,
      t.ambito,
      t.version,
    ),
    index('idx_plantilla_busqueda').on(t.programaId, t.tipo, t.ambito),
    check('plantilla_tipo_check', sql`${t.tipo} IN ('informe', 'cadena')`),
    check('plantilla_version_check', sql`${t.version} > 0`),
    check(
      'plantilla_ambito_check',
      sql`(${t.agenteId} IS NULL AND ${t.ambito} = 'base') OR (${t.agenteId} IS NOT NULL AND ${t.ambito} = ${t.agenteId}::text)`,
    ),
  ],
);
