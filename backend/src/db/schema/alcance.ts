import {
  pgTable,
  uuid,
  varchar,
  smallint,
  text,
  timestamp,
  unique,
  primaryKey,
  check,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { proyectos, agentesMonitoreo } from './proyectos';
import { columnaTenant, indiceTenant, restriccionesTenant } from './tenant';

/** Tablas de 0014 que antes solo estaban declaradas en SQL. */
export const proyectoAlcanceServicio = pgTable(
  'proyecto_alcance_servicio',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    tenantId: columnaTenant(),
    proyectoId: uuid('proyecto_id')
      .notNull()
      .references(() => proyectos.id, { onDelete: 'cascade' }),
    tipoMonitoreo: varchar('tipo_monitoreo', { length: 150 }).notNull(),
    cantidadPuntos: smallint('cantidad_puntos').notNull(),
    entregablesEsperados: text('entregables_esperados').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    indiceTenant('proyecto_alcance_servicio', t.tenantId),
    ...restriccionesTenant('proyecto_alcance_servicio', t.tenantId, t.id, [
      [t.proyectoId, proyectos.id, proyectos.tenantId],
    ]),
    unique('proyecto_alcance_servicio_proyecto_id_key').on(t.proyectoId),
    check(
      'proyecto_alcance_servicio_cantidad_puntos_check',
      sql`${t.cantidadPuntos} > 0`,
    ),
  ],
);

export const proyectoAlcanceAgentes = pgTable(
  'proyecto_alcance_agentes',
  {
    tenantId: columnaTenant(),
    proyectoId: uuid('proyecto_id')
      .notNull()
      .references(() => proyectos.id, { onDelete: 'cascade' }),
    agenteId: uuid('agente_id')
      .notNull()
      .references(() => agentesMonitoreo.id, { onDelete: 'cascade' }),
  },
  (t) => [
    indiceTenant('proyecto_alcance_agentes', t.tenantId),
    ...restriccionesTenant('proyecto_alcance_agentes', t.tenantId, undefined, [
      [t.proyectoId, proyectos.id, proyectos.tenantId],
      [t.agenteId, agentesMonitoreo.id, agentesMonitoreo.tenantId],
    ]),
    primaryKey({ columns: [t.proyectoId, t.agenteId] }),
  ],
);
