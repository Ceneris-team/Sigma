import { pgTable, uuid, varchar, text, smallint, date, timestamp, foreignKey, index } from "drizzle-orm/pg-core"
import { estadoOportunidadComercial } from "./enums"
import { usuarios } from "./auth"
import { clientes, proyectos } from "./proyectos"

export const oportunidadesComerciales = pgTable("oportunidades_comerciales", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	nombreCliente: varchar("nombre_cliente", { length: 300 }).notNull(),
	clienteId: uuid("cliente_id"),
	tipoServicio: varchar("tipo_servicio", { length: 150 }).notNull(),
	alcancePreliminar: text("alcance_preliminar"),
	puntosEstimados: smallint("puntos_estimados"),
	fechaEjecucionEstimada: date("fecha_ejecucion_estimada").notNull(),
	estado: estadoOportunidadComercial().default('en_cotizacion').notNull(),
	proyectoId: uuid("proyecto_id"),
	creadoPor: uuid("creado_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_oportunidades_estado").using("btree", table.estado.asc().nullsLast().op("enum_ops"), table.fechaEjecucionEstimada.desc().nullsLast().op("date_ops")),
	foreignKey({
		columns: [table.clienteId],
		foreignColumns: [clientes.id],
		name: "oportunidades_comerciales_cliente_id_fkey"
	}).onDelete("set null"),
	foreignKey({
		columns: [table.proyectoId],
		foreignColumns: [proyectos.id],
		name: "oportunidades_comerciales_proyecto_id_fkey"
	}).onDelete("set null"),
	foreignKey({
		columns: [table.creadoPor],
		foreignColumns: [usuarios.id],
		name: "oportunidades_comerciales_creado_por_fkey"
	}).onDelete("set null"),
]);
