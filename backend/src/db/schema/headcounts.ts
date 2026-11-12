import { columnaTenant, indiceTenant, restriccionesTenant } from './tenant';
import { pgTable, uuid, varchar, integer, boolean, date, timestamp, foreignKey, index, uniqueIndex } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"
import { proyectos } from "./proyectos"
import { usuarios } from "./auth"

/** Historial de archivos Excel importados al headcount de un proyecto. */
export const proyectoHeadcountImportaciones = pgTable("proyecto_headcount_importaciones", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	archivoUrl: varchar("archivo_url", { length: 500 }).notNull(),
	nombreOriginal: varchar("nombre_original", { length: 255 }).notNull(),
	usuarioId: uuid("usuario_id"),
	totalFilas: integer("total_filas").notNull(),
	creados: integer().notNull(),
	actualizados: integer().notNull(),
	omitidos: integer().notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('proyecto_headcount_importaciones', table.tenantId, table.id, [[table.proyectoId, proyectos.id, proyectos.tenantId]]),
	indiceTenant('proyecto_headcount_importaciones', table.tenantId),
	index("idx_proyecto_hc_importaciones_proyecto").using("btree", table.proyectoId.asc().nullsLast().op("uuid_ops"), table.createdAt.desc().nullsFirst().op("timestamptz_ops")),
	foreignKey({
		columns: [table.proyectoId],
		foreignColumns: [proyectos.id],
		name: "proyecto_hc_importaciones_proyecto_id_fkey"
	}).onDelete("cascade"),
	foreignKey({
		columns: [table.usuarioId],
		foreignColumns: [usuarios.id],
		name: "proyecto_hc_importaciones_usuario_id_fkey"
	}).onDelete("set null"),
]);

/** Padrón de personal del cliente minero por proyecto, importado desde Excel (hoja "Activos"). */
export const proyectoHeadcounts = pgTable("proyecto_headcounts", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	dni: varchar({ length: 15 }),
	codSap: varchar("cod_sap", { length: 50 }),
	nombresCompletos: varchar("nombres_completos", { length: 200 }).notNull(),
	nombres: varchar({ length: 100 }),
	apellidos: varchar({ length: 100 }),
	cargo: varchar({ length: 150 }),
	areaNombre: varchar("area_nombre", { length: 150 }),
	subAreaNombre: varchar("sub_area_nombre", { length: 150 }),
	contrato: varchar({ length: 200 }),
	frente: varchar({ length: 100 }),
	guardiaSap: varchar("guardia_sap", { length: 100 }),
	turno: varchar({ length: 100 }),
	grupo: varchar({ length: 100 }),
	grupo2: varchar("grupo_2", { length: 100 }),
	fechaIngreso: date("fecha_ingreso"),
	procedencia: varchar({ length: 150 }),
	distrito: varchar({ length: 150 }),
	activo: boolean().default(true).notNull(),
	importacionId: uuid("importacion_id"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('proyecto_headcounts', table.tenantId, table.id, [[table.proyectoId, proyectos.id, proyectos.tenantId], [table.importacionId, proyectoHeadcountImportaciones.id, proyectoHeadcountImportaciones.tenantId]]),
	indiceTenant('proyecto_headcounts', table.tenantId),
	index("idx_proyecto_headcounts_proyecto").using("btree", table.proyectoId.asc().nullsLast().op("uuid_ops")),
	index("idx_proyecto_headcounts_area").using("btree", table.proyectoId.asc().nullsLast().op("uuid_ops"), table.areaNombre.asc().nullsLast().op("text_ops")),
	index("idx_proyecto_headcounts_contrato").using("btree", table.proyectoId.asc().nullsLast().op("uuid_ops"), table.contrato.asc().nullsLast().op("text_ops")),
	index("idx_proyecto_headcounts_importacion").using("btree", table.importacionId.asc().nullsLast().op("uuid_ops")),
	uniqueIndex("uq_proyecto_headcounts_dni").using("btree", table.proyectoId.asc().op("uuid_ops"), table.dni.asc().op("text_ops")).where(sql`(dni IS NOT NULL)`),
	uniqueIndex("uq_proyecto_headcounts_sap").using("btree", table.proyectoId.asc().op("uuid_ops"), table.codSap.asc().op("text_ops")).where(sql`(dni IS NULL AND cod_sap IS NOT NULL)`),
	foreignKey({
		columns: [table.proyectoId],
		foreignColumns: [proyectos.id],
		name: "proyecto_headcounts_proyecto_id_fkey"
	}).onDelete("cascade"),
	foreignKey({
		columns: [table.importacionId],
		foreignColumns: [proyectoHeadcountImportaciones.id],
		name: "proyecto_headcounts_importacion_id_fkey"
	}).onDelete("set null"),
]);
