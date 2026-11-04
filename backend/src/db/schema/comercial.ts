import { columnaTenant, indiceTenant, restriccionesTenant } from './tenant';
import { pgTable, uuid, varchar, text, smallint, date, timestamp, foreignKey, index, unique } from "drizzle-orm/pg-core"
import { estadoOportunidadComercial } from "./enums"
import { usuarios } from "./auth"
import { clientes, proyectos, sedesMineras } from "./proyectos"

export const oportunidadesComerciales = pgTable("oportunidades_comerciales", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	codigoCotizacion: varchar("codigo_cotizacion", { length: 50 }),
	nombreCliente: varchar("nombre_cliente", { length: 300 }).notNull(),
	clienteId: uuid("cliente_id"),
	sedeMineraId: uuid("sede_minera_id"),
	tipoServicio: varchar("tipo_servicio", { length: 150 }).notNull(),
	alcancePreliminar: text("alcance_preliminar"),
	puntosEstimados: smallint("puntos_estimados"),
	fechaEjecucionEstimada: date("fecha_ejecucion_estimada").notNull(),
	estado: estadoOportunidadComercial().default('en_cotizacion').notNull(),
	proyectoId: uuid("proyecto_id"),
	convertidoEn: timestamp("convertido_en", { withTimezone: true, mode: 'string' }),
	creadoPor: uuid("creado_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('oportunidades_comerciales', table.tenantId, table.id, [[table.clienteId, clientes.id, clientes.tenantId], [table.sedeMineraId, sedesMineras.id, sedesMineras.tenantId], [table.proyectoId, proyectos.id, proyectos.tenantId]]),
	indiceTenant('oportunidades_comerciales', table.tenantId),
	index("idx_oportunidades_estado").using("btree", table.estado.asc().nullsLast().op("enum_ops"), table.fechaEjecucionEstimada.desc().nullsLast().op("date_ops")),
	unique("idx_cotizacion_codigo").on(table.codigoCotizacion),
	foreignKey({
		columns: [table.clienteId],
		foreignColumns: [clientes.id],
		name: "oportunidades_comerciales_cliente_id_fkey"
	}).onDelete("set null"),
	foreignKey({
		columns: [table.sedeMineraId],
		foreignColumns: [sedesMineras.id],
		name: "oportunidades_comerciales_sede_minera_id_fkey"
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
