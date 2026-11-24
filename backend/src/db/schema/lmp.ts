import { sql } from 'drizzle-orm';
import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  numeric,
  jsonb,
  timestamp,
  unique,
  index,
  check,
} from 'drizzle-orm/pg-core';
import { columnaTenant, indiceTenant, restriccionesTenant } from './tenant';
import { agentesMonitoreo } from './proyectos';
import { fichasMonitoreo, historialFicha } from './monitoreo';
import type { EvaluacionLmp } from '../../modules/lmp/lmp.reglas';

export const lmpNormas = pgTable(
  'lmp_normas_globales',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    codigo: varchar({ length: 80 }).notNull(),
    version: varchar({ length: 80 }).notNull(),
    agenteClave: varchar('agente_clave', { length: 60 }).notNull(),
    parametro: varchar({ length: 100 }).notNull(),
    campo: varchar({ length: 100 }).notNull(),
    unidad: varchar({ length: 30 }).notNull(),
    comparador: varchar({ length: 10 }).$type<'maximo' | 'minimo'>().notNull(),
    valor: numeric({ precision: 20, scale: 8 }).notNull(),
    fuente: text().notNull(),
    activo: boolean().default(true).notNull(),
    creadoEn: timestamp('creado_en', { withTimezone: true, mode: 'string' })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    unique('uq_lmp_norma_version').on(
      t.codigo,
      t.version,
      t.agenteClave,
      t.campo,
    ),
    check(
      'ck_lmp_norma_valor',
      sql`valor NOT IN ('NaN'::numeric,'Infinity'::numeric,'-Infinity'::numeric)`,
    ),
    check('ck_lmp_comparador', sql`comparador IN ('maximo','minimo')`),
  ],
);

export const lmpConfiguraciones = pgTable(
  'lmp_configuraciones',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    tenantId: columnaTenant(),
    agenteId: uuid('agente_id').notNull(),
    normaId: uuid('norma_id')
      .notNull()
      .references(() => lmpNormas.id),
    campo: varchar({ length: 100 }).notNull(),
    valor: numeric({ precision: 20, scale: 8 }).notNull(),
    activo: boolean().default(true).notNull(),
  },
  (t) => [
    ...restriccionesTenant('lmp_configuraciones', t.tenantId, t.id, [
      [t.agenteId, agentesMonitoreo.id, agentesMonitoreo.tenantId],
    ]),
    indiceTenant('lmp_configuraciones', t.tenantId),
    unique('uq_lmp_configuracion_campo').on(t.tenantId, t.agenteId, t.campo),
    check(
      'ck_lmp_configuracion_valor',
      sql`valor NOT IN ('NaN'::numeric,'Infinity'::numeric,'-Infinity'::numeric)`,
    ),
  ],
);

export const lmpEvaluaciones = pgTable(
  'lmp_evaluaciones',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    tenantId: columnaTenant(),
    fichaId: uuid('ficha_id').notNull(),
    aprobacionId: uuid('aprobacion_id').notNull(),
    configuracionId: uuid('configuracion_id')
      .notNull()
      .references(() => lmpConfiguraciones.id),
    estado: varchar({ length: 30 }).$type<EvaluacionLmp['estado']>().notNull(),
    detalle: jsonb().$type<EvaluacionLmp>().notNull(),
    creadoEn: timestamp('creado_en', { withTimezone: true, mode: 'string' })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    ...restriccionesTenant('lmp_evaluaciones', t.tenantId, t.id, [
      [t.fichaId, fichasMonitoreo.id, fichasMonitoreo.tenantId],
      [t.aprobacionId, historialFicha.id, historialFicha.tenantId],
      [t.configuracionId, lmpConfiguraciones.id, lmpConfiguraciones.tenantId],
    ]),
    indiceTenant('lmp_evaluaciones', t.tenantId),
    unique('uq_lmp_evaluacion_aprobacion').on(
      t.aprobacionId,
      t.configuracionId,
    ),
    index('idx_lmp_evaluaciones_reporte').on(t.tenantId, t.estado, t.creadoEn),
    check(
      'ck_lmp_evaluacion_estado',
      sql`estado IN ('excedido','conforme','sin_resultado','unidad_incompatible')`,
    ),
  ],
);
