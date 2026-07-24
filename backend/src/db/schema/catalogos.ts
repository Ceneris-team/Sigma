import { pgTable, uuid, varchar, integer, boolean, timestamp, unique } from "drizzle-orm/pg-core"

export const catalogoOpciones = pgTable("catalogo_opciones", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	campo: varchar({ length: 100 }).notNull(),
	valor: varchar({ length: 300 }).notNull(),
	orden: integer().default(0).notNull(),
	activo: boolean().default(true).notNull(),
	creadoPor: uuid("creado_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	unique("catalogo_opciones_campo_valor_key").on(table.campo, table.valor),
]);
