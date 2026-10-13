import { pgTable, uuid, varchar, integer, boolean, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"

export const catalogoOpciones = pgTable("catalogo_opciones", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	campo: varchar({ length: 100 }).notNull(),
	valor: varchar({ length: 300 }).notNull(),
	orden: integer().default(0).notNull(),
	activo: boolean().default(true).notNull(),
	creadoPor: uuid("creado_por"),
	// null = catálogo compartido entre programas reales; con valor = isla de un programa demo (0073).
	programaId: uuid("programa_id"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	uniqueIndex("catalogo_opciones_campo_valor_compartido_key").on(table.campo, table.valor).where(sql`programa_id IS NULL`),
	uniqueIndex("catalogo_opciones_campo_valor_programa_key").on(table.programaId, table.campo, table.valor).where(sql`programa_id IS NOT NULL`),
	index("idx_catalogo_opciones_programa").on(table.programaId),
]);
