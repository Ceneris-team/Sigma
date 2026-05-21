import { pgTable, uuid, varchar, date, text, jsonb, boolean, integer, timestamp, foreignKey, index, unique } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"
import { estadoSync, estadoAptitud, estadoEmo, fuenteEmo } from "./enums"
import { personal, usuarios } from "./auth"

export const emosSyncLog = pgTable("emos_sync_log", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	mecanismo: varchar({ length: 50 }),
	iniciadoEn: timestamp("iniciado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	finalizadoEn: timestamp("finalizado_en", { withTimezone: true, mode: 'string' }),
	totalRecibidos: integer("total_recibidos").default(0).notNull(),
	totalProcesados: integer("total_procesados").default(0).notNull(),
	totalErrores: integer("total_errores").default(0).notNull(),
	totalDescartados: integer("total_descartados").default(0).notNull(),
	observaciones: text(),
	ejecutadoPor: uuid("ejecutado_por"),
}, (table) => [
	foreignKey({
		columns: [table.ejecutadoPor],
		foreignColumns: [usuarios.id],
		name: "emos_sync_log_ejecutado_por_fkey"
	}).onDelete("set null"),
]);

export const emosStaging = pgTable("emos_staging", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	refExternaId: varchar("ref_externa_id", { length: 100 }),
	dniPersonal: varchar("dni_personal", { length: 15 }).notNull(),
	fechaEmision: date("fecha_emision"),
	fechaVencimiento: date("fecha_vencimiento"),
	estadoAptitudRaw: varchar("estado_aptitud_raw", { length: 50 }),
	restriccionesRaw: text("restricciones_raw"),
	datosClinicosJson: jsonb("datos_clinicos_json"),
	estadoSync: estadoSync("estado_sync").default('pendiente').notNull(),
	errorMensaje: text("error_mensaje"),
	procesadoEn: timestamp("procesado_en", { withTimezone: true, mode: 'string' }),
	syncLogId: uuid("sync_log_id"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_emos_staging_estado").using("btree", table.estadoSync.asc().nullsLast().op("enum_ops")).where(sql`(estado_sync = 'pendiente'::estado_sync)`),
	foreignKey({
		columns: [table.syncLogId],
		foreignColumns: [emosSyncLog.id],
		name: "emos_staging_sync_log_id_fkey"
	}).onDelete("set null"),
]);

export const alertasEmo = pgTable("alertas_emo", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	tipoEntidad: varchar("tipo_entidad", { length: 50 }).notNull(),
	entidadId: uuid("entidad_id").notNull(),
	diasAnticipacion: integer("dias_anticipacion").notNull(),
	enviadaEn: timestamp("enviada_en", { withTimezone: true, mode: 'string' }),
	leida: boolean().notNull().default(false),
	personalId: uuid("personal_id"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_alertas_emo_personal").using("btree", table.personalId.asc().nullsLast().op("uuid_ops"), table.diasAnticipacion.asc().nullsLast().op("int4_ops")),
	foreignKey({
		columns: [table.personalId],
		foreignColumns: [personal.id],
		name: "alertas_emo_personal_id_fkey"
	}).onDelete("cascade"),
]);

export const emos = pgTable("emos", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	personalId: uuid("personal_id").notNull(),
	fechaEmision: date("fecha_emision").notNull(),
	fechaVencimiento: date("fecha_vencimiento").notNull(),
	estadoAptitud: estadoAptitud("estado_aptitud").notNull(),
	restricciones: text(),
	estadoEmo: estadoEmo("estado_emo").default('vigente').notNull(),
	vigente: boolean().default(true).notNull(),
	fuenteOrigen: fuenteEmo("fuente_origen").default('manual').notNull(),
	refExternaId: varchar("ref_externa_id", { length: 100 }),
	stagingId: uuid("staging_id"),
	registradoPor: uuid("registrado_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_emos_personal").using("btree", table.personalId.asc().nullsLast().op("bool_ops"), table.vigente.asc().nullsLast().op("bool_ops")),
	index("idx_emos_vencimiento").using("btree", table.fechaVencimiento.asc().nullsLast().op("date_ops")).where(sql`(estado_emo <> 'vencido'::estado_emo)`),
	foreignKey({
		columns: [table.personalId],
		foreignColumns: [personal.id],
		name: "emos_personal_id_fkey"
	}).onDelete("cascade"),
	foreignKey({
		columns: [table.stagingId],
		foreignColumns: [emosStaging.id],
		name: "emos_staging_id_fkey"
	}).onDelete("set null"),
	foreignKey({
		columns: [table.registradoPor],
		foreignColumns: [usuarios.id],
		name: "emos_registrado_por_fkey"
	}).onDelete("set null"),
]);
