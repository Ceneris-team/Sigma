import { programas } from './proyectos';
import { columnaTenant, indiceTenant, restriccionesTenant } from './tenant';
import { pgTable, uuid, varchar, integer, boolean, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"

export const catalogoOpciones = pgTable("catalogo_opciones", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	campo: varchar({ length: 100 }).notNull(),
	valor: varchar({ length: 300 }).notNull(),
	orden: integer().default(0).notNull(),
	activo: boolean().default(true).notNull(),
	creadoPor: uuid("creado_por"),
	programaId: uuid('programa_id').notNull().$defaultFn(() => sql`NULL::uuid`),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('catalogo_opciones', table.tenantId, table.id, [[table.programaId, programas.id, programas.tenantId]]),
	indiceTenant('catalogo_opciones', table.tenantId),
	uniqueIndex("catalogo_opciones_campo_valor_programa_key").on(table.programaId, table.campo, table.valor),
	index("idx_catalogo_opciones_programa").on(table.programaId),
]);
