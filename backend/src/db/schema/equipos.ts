import { pgTable, uuid, varchar, text, boolean, date, timestamp, foreignKey, index, unique, check } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"
import { estadoCalibracion, estadoOperatividad, ubicacionEquipo, estadoDevolucionEquipo, tipoAlertaVencimiento } from "./enums"
import { usuarios } from "./auth"
import { proyectos } from "./proyectos"

export const tiposEquipo = pgTable("tipos_equipo", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	nombre: varchar({ length: 100 }).notNull(),
	descripcion: text(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	unique("tipos_equipo_nombre_key").on(table.nombre),
]);

export const equipos = pgTable("equipos", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	tipoEquipoId: uuid("tipo_equipo_id").notNull(),
	numeroSerie: varchar("numero_serie", { length: 100 }).notNull(),
	nombreModelo: varchar("nombre_modelo", { length: 150 }),
	marca: varchar({ length: 100 }),
	estadoCalibracion: estadoCalibracion("estado_calibracion").default('sin_certificado').notNull(),
	fechaProximaCalibracion: date("fecha_proxima_calibracion"),
	estadoOperatividad: estadoOperatividad("estado_operatividad").default('operativo').notNull(),
	ubicacion: ubicacionEquipo().default('en_oficina').notNull(),
	proyectoAsignadoId: uuid("proyecto_asignado_id"),
	fechaRetornoEstimada: date("fecha_retorno_estimada"),
	activo: boolean().default(true).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_equipos_estado").using("btree", table.estadoOperatividad.asc().nullsLast().op("enum_ops"), table.estadoCalibracion.asc().nullsLast().op("enum_ops")).where(sql`(activo = true)`),
	index("idx_equipos_proyecto").using("btree", table.proyectoAsignadoId.asc().nullsLast().op("uuid_ops")).where(sql`(proyecto_asignado_id IS NOT NULL)`),
	foreignKey({
		columns: [table.tipoEquipoId],
		foreignColumns: [tiposEquipo.id],
		name: "equipos_tipo_equipo_id_fkey"
	}),
	foreignKey({
		columns: [table.proyectoAsignadoId],
		foreignColumns: [proyectos.id],
		name: "equipos_proyecto_asignado_id_fkey"
	}).onDelete("set null"),
	unique("equipos_numero_serie_key").on(table.numeroSerie),
]);

export const certificadosCalibracion = pgTable("certificados_calibracion", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	equipoId: uuid("equipo_id").notNull(),
	numeroCertificado: varchar("numero_certificado", { length: 100 }).notNull(),
	laboratorio: varchar({ length: 200 }).notNull(),
	fechaEmision: date("fecha_emision").notNull(),
	fechaVencimiento: date("fecha_vencimiento").notNull(),
	archivoPdfUrl: varchar("archivo_pdf_url", { length: 500 }).notNull(),
	archivoPdfNombre: varchar("archivo_pdf_nombre", { length: 255 }),
	vigente: boolean().default(true).notNull(),
	subidoPor: uuid("subido_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_calibracion_equipo").using("btree", table.equipoId.asc().nullsLast().op("bool_ops"), table.vigente.asc().nullsLast().op("bool_ops")),
	index("idx_calibracion_vencimiento").using("btree", table.fechaVencimiento.asc().nullsLast().op("date_ops")).where(sql`(vigente = true)`),
	foreignKey({
		columns: [table.equipoId],
		foreignColumns: [equipos.id],
		name: "certificados_calibracion_equipo_id_fkey"
	}).onDelete("cascade"),
	foreignKey({
		columns: [table.subidoPor],
		foreignColumns: [usuarios.id],
		name: "certificados_calibracion_subido_por_fkey"
	}).onDelete("set null"),
	check("certificados_calibracion_check", sql`fecha_vencimiento >= fecha_emision`),
]);

export const equiposHistorialEstado = pgTable("equipos_historial_estado", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	equipoId: uuid("equipo_id").notNull(),
	operatividadAnterior: estadoOperatividad("operatividad_anterior"),
	operatividadNueva: estadoOperatividad("operatividad_nueva").notNull(),
	ubicacionAnterior: ubicacionEquipo("ubicacion_anterior"),
	ubicacionNueva: ubicacionEquipo("ubicacion_nueva").notNull(),
	motivo: text(),
	registradoPor: uuid("registrado_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
		columns: [table.equipoId],
		foreignColumns: [equipos.id],
		name: "equipos_historial_estado_equipo_id_fkey"
	}).onDelete("cascade"),
	foreignKey({
		columns: [table.registradoPor],
		foreignColumns: [usuarios.id],
		name: "equipos_historial_estado_registrado_por_fkey"
	}).onDelete("set null"),
]);

// proyectoEquipos vive aquí porque equipos depende de proyectos (evita dependencia circular)
export const proyectoEquipos = pgTable("proyecto_equipos", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	equipoId: uuid("equipo_id").notNull(),
	fechaAsignacion: date("fecha_asignacion").notNull(),
	fechaDevolucion: date("fecha_devolucion"),
	asignadoPor: uuid("asignado_por"),
	estadoDevolucion: estadoDevolucionEquipo("estado_devolucion"),
	observacionDevolucion: varchar("observacion_devolucion", { length: 500 }),
	registradoDevolucionPor: uuid("registrado_devolucion_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_proy_equipos_activo").using("btree", table.proyectoId.asc().nullsLast().op("uuid_ops"), table.equipoId.asc().nullsLast().op("uuid_ops")).where(sql`(fecha_devolucion IS NULL)`),
	index("idx_proy_eq_devolucion").using("btree", table.equipoId.asc().nullsLast().op("uuid_ops"), table.fechaDevolucion.asc().nullsLast().op("date_ops")).where(sql`(fecha_devolucion IS NOT NULL)`),
	foreignKey({
		columns: [table.proyectoId],
		foreignColumns: [proyectos.id],
		name: "proyecto_equipos_proyecto_id_fkey"
	}).onDelete("cascade"),
	foreignKey({
		columns: [table.equipoId],
		foreignColumns: [equipos.id],
		name: "proyecto_equipos_equipo_id_fkey"
	}).onDelete("cascade"),
	foreignKey({
		columns: [table.asignadoPor],
		foreignColumns: [usuarios.id],
		name: "proyecto_equipos_asignado_por_fkey"
	}).onDelete("set null"),
	foreignKey({
		columns: [table.registradoDevolucionPor],
		foreignColumns: [usuarios.id],
		name: "proyecto_equipos_registrado_devolucion_por_fkey"
	}).onDelete("set null"),
]);

export const alertasVencimiento = pgTable("alertas_vencimiento", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	tipoEntidad: varchar("tipo_entidad", { length: 30 }).notNull(),
	entidadId: uuid("entidad_id").notNull(),
	tipoAlerta: tipoAlertaVencimiento("tipo_alerta").notNull(),
	enviadaEn: timestamp("enviada_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	emailDestino: varchar("email_destino", { length: 150 }).notNull(),
	leida: boolean().default(false).notNull(),
	leidaEn: timestamp("leida_en", { withTimezone: true, mode: 'string' }),
}, (table) => [
	index("idx_alertas_no_leidas").using("btree", table.tipoEntidad.asc().nullsLast().op("text_ops"), table.leida.asc().nullsLast().op("bool_ops")).where(sql`(leida = false)`),
	check("alertas_vencimiento_tipo_entidad_check", sql`tipo_entidad IN ('equipo_calibracion', 'personal_emo', 'personal_habilitacion')`),
]);
