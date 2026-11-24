import { columnaTenant, indiceTenant, restriccionesTenant } from './tenant';
import {
  pgTable,
  uuid,
  varchar,
  text,
  integer,
  jsonb,
  timestamp,
  unique,
  index,
  check,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { agentesMonitoreo, programas } from './proyectos';

/**
 * HU-35: exportación Excel de la Base de Datos por agente (migración 0120).
 *
 * `exportacion_columnas_agente` guarda, por programa y agente, qué columnas
 * del catálogo de la Base de Datos (`COLUMNAS_BASE_DATOS`) salen en su Excel y
 * en qué orden. Sin fila, el agente usa el layout completo auditado.
 *
 * `exportaciones_excel` es la cola de exportaciones pedidas: se generan en
 * segundo plano y quien la pidió recibe un aviso al terminar.
 *
 * Nacen con tenant (HT-20) en su propia migración: van en
 * TABLAS_TENANT_POSTERIORES_A_0117 (tenant-manifest.ts), no en TABLAS_NEGOCIO.
 */
export const exportacionColumnasAgente = pgTable(
  'exportacion_columnas_agente',
  {
    tenantId: columnaTenant(),
    id: uuid().defaultRandom().primaryKey().notNull(),
    programaId: uuid('programa_id')
      .notNull()
      .references(() => programas.id, { onDelete: 'cascade' }),
    agenteId: uuid('agente_id')
      .notNull()
      .references(() => agentesMonitoreo.id, { onDelete: 'cascade' }),
    /** Códigos de columna en el orden en que salen en el Excel. */
    columnas: jsonb().$type<string[]>().notNull(),
    actualizadoPor: uuid('actualizado_por'),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    ...restriccionesTenant(
      'exportacion_columnas_agente',
      table.tenantId,
      table.id,
      [
        [table.programaId, programas.id, programas.tenantId],
        [table.agenteId, agentesMonitoreo.id, agentesMonitoreo.tenantId],
      ],
    ),
    indiceTenant('exportacion_columnas_agente', table.tenantId),
    unique('uq_exportacion_columnas_programa_agente').on(
      table.programaId,
      table.agenteId,
    ),
  ],
);

export const ESTADOS_EXPORTACION = [
  'pendiente',
  'procesando',
  'lista',
  'error',
] as const;
export type EstadoExportacion = (typeof ESTADOS_EXPORTACION)[number];

export const exportacionesExcel = pgTable(
  'exportaciones_excel',
  {
    tenantId: columnaTenant(),
    id: uuid().defaultRandom().primaryKey().notNull(),
    programaId: uuid('programa_id')
      .notNull()
      .references(() => programas.id, { onDelete: 'cascade' }),
    /** Agente exportado; null = Base de Datos completa (todos los agentes). */
    agenteId: uuid('agente_id').references(() => agentesMonitoreo.id, {
      onDelete: 'set null',
    }),
    solicitadoPor: uuid('solicitado_por'),
    filtros: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    estado: varchar({ length: 15 })
      .$type<EstadoExportacion>()
      .notNull()
      .default('pendiente'),
    filas: integer(),
    nombreArchivo: varchar('nombre_archivo', { length: 200 }),
    /** Ruta relativa dentro de `storage/exportaciones`; nunca se sirve como estático. */
    archivo: text(),
    error: text(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .defaultNow()
      .notNull(),
    terminadoEn: timestamp('terminado_en', {
      withTimezone: true,
      mode: 'string',
    }),
    expiraEn: timestamp('expira_en', { withTimezone: true, mode: 'string' }),
    avisoVistoEn: timestamp('aviso_visto_en', {
      withTimezone: true,
      mode: 'string',
    }),
  },
  (table) => [
    // OBS-44 (0141): la FK compuesta del agente hace SET NULL solo sobre
    // agente_id; Drizzle no lo expresa, la acción real la fija la migración.
    ...restriccionesTenant('exportaciones_excel', table.tenantId, table.id, [
      [table.programaId, programas.id, programas.tenantId],
      [table.agenteId, agentesMonitoreo.id, agentesMonitoreo.tenantId],
    ]),
    indiceTenant('exportaciones_excel', table.tenantId),
    index('idx_exportaciones_excel_solicitante').on(
      table.solicitadoPor,
      table.createdAt,
    ),
    check(
      'exportaciones_excel_estado_check',
      sql`${table.estado} IN ('pendiente', 'procesando', 'lista', 'error')`,
    ),
  ],
);
