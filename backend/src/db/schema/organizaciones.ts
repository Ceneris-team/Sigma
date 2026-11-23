import { sql } from 'drizzle-orm';
import {
  check,
  pgTable,
  timestamp,
  uuid,
  varchar,
  jsonb,
} from 'drizzle-orm/pg-core';

/** Raíz de propiedad. Conserva el UUID del antiguo programa, también para demos. */
export const organizaciones = pgTable(
  'organizaciones',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    nombre: varchar({ length: 200 }).notNull(),
    plan: varchar({ length: 40 }).default('estandar').notNull(),
    estado: varchar({ length: 20 }).default('activo').notNull(),
    configuracion: jsonb()
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    /** HU-46 (0133): NULL = activa; con valor, solo el owner entra. Fuera de `estado` a propósito. */
    suspendidaEn: timestamp('suspendida_en', {
      withTimezone: true,
      mode: 'string',
    }),
    motivoSuspension: varchar('motivo_suspension', { length: 500 }),
    suspendidaPor: uuid('suspendida_por'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    check('organizaciones_plan_check', sql`btrim(${t.plan}) <> ''`),
    check(
      'organizaciones_estado_check',
      sql`${t.estado} IN ('activo', 'completado', 'inactivo', 'en_construccion')`,
    ),
    check(
      'organizaciones_configuracion_check',
      sql`jsonb_typeof(${t.configuracion}) = 'object'`,
    ),
  ],
);
