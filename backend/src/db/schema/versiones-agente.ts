import {
  pgTable,
  uuid,
  integer,
  jsonb,
  text,
  varchar,
  timestamp,
  unique,
  foreignKey,
} from 'drizzle-orm/pg-core';
import { columnaTenant, indiceTenant } from './tenant';
import { agentesMonitoreo, programas } from './proyectos';
import { usuarios } from './auth';
export const agenteDefinicionVersiones = pgTable(
  'agente_definicion_versiones',
  {
    id: uuid().defaultRandom().primaryKey(),
    tenantId: columnaTenant(),
    programaId: uuid('programa_id').notNull(),
    agenteId: uuid('agente_id').notNull(),
    version: integer().notNull(),
    definicion: jsonb().$type<Record<string, unknown>>().notNull(),
    creadoPor: uuid('creado_por').references(() => usuarios.id, {
      onDelete: 'set null',
    }),
    autorNombre: text('autor_nombre').notNull(),
    motivo: text().notNull(),
    origen: varchar({ length: 20 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    indiceTenant('agente_definicion_versiones', t.tenantId),
    unique('agente_definicion_versiones_agente_id_version_key').on(
      t.agenteId,
      t.version,
    ),
    unique('agente_definicion_versiones_id_agente_id_tenant_id_key').on(
      t.id,
      t.agenteId,
      t.tenantId,
    ),
    unique('agente_definicion_versiones_id_tenant_id_key').on(t.id, t.tenantId),
    foreignKey({
      columns: [t.programaId, t.tenantId],
      foreignColumns: [programas.id, programas.tenantId],
    }).onDelete('cascade'),
    foreignKey({
      columns: [t.agenteId, t.tenantId],
      foreignColumns: [agentesMonitoreo.id, agentesMonitoreo.tenantId],
    }),
  ],
);
