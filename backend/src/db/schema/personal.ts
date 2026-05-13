import { pgTable, uuid, text, date, timestamp, foreignKey, index, check } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"
import { disponibilidadPersonal, tipoAusencia, estadoAusencia } from "./enums"
import { personal, usuarios } from "./auth"
import { sedesMineras } from "./proyectos"

export const personalHistorialDisponibilidad = pgTable("personal_historial_disponibilidad", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	personalId: uuid("personal_id").notNull(),
	disponibilidadAnterior: disponibilidadPersonal("disponibilidad_anterior"),
	disponibilidadNueva: disponibilidadPersonal("disponibilidad_nueva").notNull(),
	motivo: text(),
	registradoPor: uuid("registrado_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
		columns: [table.personalId],
		foreignColumns: [personal.id],
		name: "personal_historial_disponibilidad_personal_id_fkey"
	}).onDelete("cascade"),
	foreignKey({
		columns: [table.registradoPor],
		foreignColumns: [usuarios.id],
		name: "personal_historial_disponibilidad_registrado_por_fkey"
	}).onDelete("set null"),
]);

export const ausencias = pgTable("ausencias", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	personalId: uuid("personal_id").notNull(),
	tipo: tipoAusencia().notNull(),
	fechaInicio: date("fecha_inicio").notNull(),
	fechaFin: date("fecha_fin").notNull(),
	motivo: text(),
	estado: estadoAusencia().default('pendiente').notNull(),
	aprobadoPor: uuid("aprobado_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_ausencias_personal").using("btree", table.personalId.asc().nullsLast().op("date_ops"), table.fechaInicio.asc().nullsLast().op("date_ops"), table.fechaFin.asc().nullsLast().op("date_ops")),
	foreignKey({
		columns: [table.personalId],
		foreignColumns: [personal.id],
		name: "ausencias_personal_id_fkey"
	}).onDelete("cascade"),
	foreignKey({
		columns: [table.aprobadoPor],
		foreignColumns: [usuarios.id],
		name: "ausencias_aprobado_por_fkey"
	}).onDelete("set null"),
	check("ausencias_check", sql`fecha_fin >= fecha_inicio`),
]);
