import { columnaTenant, indiceTenant, restriccionesTenant } from './tenant';
import { pgTable, uuid, varchar, text, boolean, smallint, numeric, date, timestamp, foreignKey, index, unique, check, pgEnum } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"
import { disponibilidadPersonal, tipoAusencia, estadoAusencia, estadoHabilitacion, fuenteAusencia } from "./enums"
import { personal, usuarios } from "./auth"
import { sedesMineras, proyectos } from "./proyectos"

export const estadoHorasExtra = pgEnum("estado_horas_extra", [
  'solicitada',
  'aprobada_jefe',
  'aprobada_gerencia',
  'rechazada',
  'ejecutada',
  'cancelada',
]);

export const horasExtraSolicitudes = pgTable("horas_extra_solicitudes", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	personalId: uuid("personal_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	fechaTrabajo: date("fecha_trabajo").notNull(),
	horasSolicitadas: numeric("horas_solicitadas", { precision: 4, scale: 2 }).notNull(),
	costoEstimado: numeric("costo_estimado", { precision: 10, scale: 2 }),
	justificacion: text().notNull(),
	estado: estadoHorasExtra().default('solicitada').notNull(),
	solicitadoPor: uuid("solicitado_por").notNull(),
	solicitadoEn: timestamp("solicitado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	aprobadoJefePor: uuid("aprobado_jefe_por"),
	aprobadoJefeEn: timestamp("aprobado_jefe_en", { withTimezone: true, mode: 'string' }),
	aprobadoJefeComentario: text("aprobado_jefe_comentario"),
	aprobadoGerenciaPor: uuid("aprobado_gerencia_por"),
	aprobadoGerenciaEn: timestamp("aprobado_gerencia_en", { withTimezone: true, mode: 'string' }),
	aprobadoGerenciaComentario: text("aprobado_gerencia_comentario"),
	rechazadoPor: uuid("rechazado_por"),
	rechazadoEn: timestamp("rechazado_en", { withTimezone: true, mode: 'string' }),
	rechazoMotivo: text("rechazo_motivo"),
	notificadoComercialEn: timestamp("notificado_comercial_en", { withTimezone: true, mode: 'string' }),
	refExternaRrhh: varchar("ref_externa_rrhh", { length: 100 }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('horas_extra_solicitudes', table.tenantId, table.id, [[table.personalId, personal.id, personal.tenantId], [table.proyectoId, proyectos.id, proyectos.tenantId]]),
	indiceTenant('horas_extra_solicitudes', table.tenantId),
	index("idx_horas_extra_personal").using("btree", table.personalId.asc().nullsLast().op("uuid_ops"), table.fechaTrabajo.desc().nullsFirst().op("date_ops")),
	index("idx_horas_extra_proyecto").using("btree", table.proyectoId.asc().nullsLast().op("uuid_ops"), table.estado.asc().nullsLast().op("enum_ops"), table.fechaTrabajo.asc().nullsLast().op("date_ops")),
	index("idx_horas_extra_estado").using("btree", table.estado.asc().nullsLast().op("enum_ops"), table.solicitadoEn.desc().nullsFirst().op("timestamptz_ops")),
	foreignKey({
		columns: [table.personalId],
		foreignColumns: [personal.id],
		name: "horas_extra_solicitudes_personal_id_fkey"
	}).onDelete("cascade"),
	foreignKey({
		columns: [table.proyectoId],
		foreignColumns: [proyectos.id],
		name: "horas_extra_solicitudes_proyecto_id_fkey"
	}).onDelete("cascade"),
	foreignKey({
		columns: [table.solicitadoPor],
		foreignColumns: [usuarios.id],
		name: "horas_extra_solicitudes_solicitado_por_fkey"
	}),
	foreignKey({
		columns: [table.aprobadoJefePor],
		foreignColumns: [usuarios.id],
		name: "horas_extra_solicitudes_aprobado_jefe_por_fkey"
	}).onDelete("set null"),
	foreignKey({
		columns: [table.aprobadoGerenciaPor],
		foreignColumns: [usuarios.id],
		name: "horas_extra_solicitudes_aprobado_gerencia_por_fkey"
	}).onDelete("set null"),
	foreignKey({
		columns: [table.rechazadoPor],
		foreignColumns: [usuarios.id],
		name: "horas_extra_solicitudes_rechazado_por_fkey"
	}).onDelete("set null"),
	check("horas_extra_check", sql`horas_solicitadas > 0 AND horas_solicitadas <= 12`),
]);

export const personalHistorialDisponibilidad = pgTable("personal_historial_disponibilidad", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	personalId: uuid("personal_id").notNull(),
	disponibilidadAnterior: disponibilidadPersonal("disponibilidad_anterior"),
	disponibilidadNueva: disponibilidadPersonal("disponibilidad_nueva").notNull(),
	motivo: text(),
	registradoPor: uuid("registrado_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('personal_historial_disponibilidad', table.tenantId, table.id, [[table.personalId, personal.id, personal.tenantId]]),
	indiceTenant('personal_historial_disponibilidad', table.tenantId),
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
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	personalId: uuid("personal_id").notNull(),
	tipo: tipoAusencia().notNull(),
	fechaInicio: date("fecha_inicio").notNull(),
	fechaFin: date("fecha_fin").notNull(),
	motivo: text(),
	estado: estadoAusencia().default('pendiente').notNull(),
	aprobadoPor: uuid("aprobado_por"),
	solicitadoPor: uuid("solicitado_por"),
	validadoLiderPor: uuid("validado_lider_por"),
	validadoLiderEn: timestamp("validado_lider_en", { withTimezone: true, mode: 'string' }),
	aprobadoRrhhPor: uuid("aprobado_rrhh_por"),
	aprobadoRrhhEn: timestamp("aprobado_rrhh_en", { withTimezone: true, mode: 'string' }),
	motivoRechazo: text("motivo_rechazo"),
	documentoRespaldoUrl: varchar("documento_respaldo_url", { length: 500 }),
	documentoRespaldoNombre: varchar("documento_respaldo_nombre", { length: 255 }),
	fuente: fuenteAusencia().default('manual').notNull(),
	refExternaRrhh: varchar("ref_externa_rrhh", { length: 100 }), // HU-10
	notificacionPushEn: timestamp("notificacion_push_en", { withTimezone: true, mode: 'string' }), // HU-16
	notificacionPushError: text("notificacion_push_error"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('ausencias', table.tenantId, table.id, [[table.personalId, personal.id, personal.tenantId]]),
	indiceTenant('ausencias', table.tenantId),
	index("idx_ausencias_personal").using("btree", table.personalId.asc().nullsLast().op("uuid_ops"), table.fechaInicio.asc().nullsLast().op("date_ops"), table.fechaFin.asc().nullsLast().op("date_ops")),
	index("idx_ausencias_estado").using("btree", table.estado.asc().nullsLast().op("enum_ops"), table.personalId.asc().nullsLast().op("uuid_ops")).where(sql`(estado IN ('pendiente', 'aprobado_lider', 'pendiente_rrhh'))`),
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
	foreignKey({
		columns: [table.solicitadoPor],
		foreignColumns: [usuarios.id],
		name: "ausencias_solicitado_por_fkey"
	}).onDelete("set null"),
	foreignKey({
		columns: [table.validadoLiderPor],
		foreignColumns: [usuarios.id],
		name: "ausencias_validado_lider_por_fkey"
	}).onDelete("set null"),
	foreignKey({
		columns: [table.aprobadoRrhhPor],
		foreignColumns: [usuarios.id],
		name: "ausencias_aprobado_rrhh_por_fkey"
	}).onDelete("set null"),
	check("ausencias_check", sql`fecha_fin >= fecha_inicio`),
]);

export const tiposHabilitacion = pgTable("tipos_habilitacion", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	sedeMineraId: uuid("sede_minera_id").notNull(),
	nombre: varchar({ length: 200 }).notNull(),
	descripcion: text(),
	diasValidez: smallint("dias_validez"),
	obligatorio: boolean().default(true).notNull(),
	activo: boolean().default(true).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('tipos_habilitacion', table.tenantId, table.id, [[table.sedeMineraId, sedesMineras.id, sedesMineras.tenantId]]),
	indiceTenant('tipos_habilitacion', table.tenantId),
	unique("tipos_habilitacion_sede_minera_id_nombre_key").on(table.sedeMineraId, table.nombre),
	index("idx_tipos_hab_sede").using("btree", table.sedeMineraId.asc().nullsLast().op("uuid_ops")).where(sql`(activo = true)`),
	foreignKey({
		columns: [table.sedeMineraId],
		foreignColumns: [sedesMineras.id],
		name: "tipos_habilitacion_sede_minera_id_fkey"
	}).onDelete("cascade"),
]);

export const personalHabilitaciones = pgTable("personal_habilitaciones", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	personalId: uuid("personal_id").notNull(),
	tipoHabilitacionId: uuid("tipo_habilitacion_id").notNull(),
	fechaEmision: date("fecha_emision").notNull(),
	fechaVencimiento: date("fecha_vencimiento"),
	estado: estadoHabilitacion().default('sin_documento').notNull(),
	archivoPdfUrl: varchar("archivo_pdf_url", { length: 500 }),
	archivoPdfNombre: varchar("archivo_pdf_nombre", { length: 255 }),
	vigente: boolean().default(true).notNull(),
	registradoPor: uuid("registrado_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('personal_habilitaciones', table.tenantId, table.id, [[table.personalId, personal.id, personal.tenantId], [table.tipoHabilitacionId, tiposHabilitacion.id, tiposHabilitacion.tenantId]]),
	indiceTenant('personal_habilitaciones', table.tenantId),
	index("idx_hab_personal_vigente").using("btree", table.personalId.asc().nullsLast().op("uuid_ops"), table.vigente.asc().nullsLast().op("bool_ops")).where(sql`(vigente = true)`),
	index("idx_hab_tipo").using("btree", table.tipoHabilitacionId.asc().nullsLast().op("uuid_ops"), table.estado.asc().nullsLast().op("enum_ops")),
	foreignKey({
		columns: [table.personalId],
		foreignColumns: [personal.id],
		name: "personal_habilitaciones_personal_id_fkey"
	}).onDelete("cascade"),
	foreignKey({
		columns: [table.tipoHabilitacionId],
		foreignColumns: [tiposHabilitacion.id],
		name: "personal_habilitaciones_tipo_habilitacion_id_fkey"
	}).onDelete("cascade"),
	foreignKey({
		columns: [table.registradoPor],
		foreignColumns: [usuarios.id],
		name: "personal_habilitaciones_registrado_por_fkey"
	}).onDelete("set null"),
	check("personal_habilitaciones_check", sql`fecha_vencimiento IS NULL OR fecha_vencimiento >= fecha_emision`),
]);

export const jornadasCampo = pgTable("jornadas_campo", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	personalId: uuid("personal_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	fecha: date().notNull(),
	horasJornada: smallint("horas_jornada").default(12).notNull(),
	generaDescanso: boolean("genera_descanso").default(true).notNull(),
	notas: text(),
	registradoPor: uuid("registrado_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('jornadas_campo', table.tenantId, table.id, [[table.personalId, personal.id, personal.tenantId], [table.proyectoId, proyectos.id, proyectos.tenantId]]),
	indiceTenant('jornadas_campo', table.tenantId),
	unique("jornadas_campo_personal_id_fecha_key").on(table.personalId, table.fecha),
	index("idx_jornadas_proyecto").using("btree", table.proyectoId.asc().nullsLast().op("uuid_ops"), table.personalId.asc().nullsLast().op("uuid_ops"), table.fecha.asc().nullsLast().op("date_ops")),
	index("idx_jornadas_personal").using("btree", table.personalId.asc().nullsLast().op("uuid_ops"), table.fecha.desc().nullsFirst().op("date_ops")).where(sql`(genera_descanso = true)`),
	foreignKey({
		columns: [table.personalId],
		foreignColumns: [personal.id],
		name: "jornadas_campo_personal_id_fkey"
	}).onDelete("cascade"),
	foreignKey({
		columns: [table.proyectoId],
		foreignColumns: [proyectos.id],
		name: "jornadas_campo_proyecto_id_fkey"
	}).onDelete("cascade"),
	foreignKey({
		columns: [table.registradoPor],
		foreignColumns: [usuarios.id],
		name: "jornadas_campo_registrado_por_fkey"
	}).onDelete("set null"),
	check("jornadas_campo_horas_jornada_check", sql`horas_jornada IN (8, 10, 12)`),
]);

/**
 * Listado SAP de referencia (Cerro Verde) — ver 0057_personal_sap.sql. No tiene
 * FK a `personal` (el Excel de origen no trae DNI, solo código SAP): es una tabla
 * de solo consulta para que el monitorista VALIDE la superintendencia que escribió
 * a mano en la cadena, nunca para autocompletarla.
 */
export const personalSap = pgTable("personal_sap", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	codSap: varchar("cod_sap", { length: 50 }).notNull(),
	nombreCompletoSap: varchar("nombre_completo_sap", { length: 200 }).notNull(),
	nombreColaborador: varchar("nombre_colaborador", { length: 150 }),
	puesto: varchar({ length: 200 }),
	gerenciaGeneral: varchar("gerencia_general", { length: 150 }),
	gerencia: varchar({ length: 200 }),
	superintendencia: varchar({ length: 200 }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('personal_sap', table.tenantId, table.id, []),
	indiceTenant('personal_sap', table.tenantId),
	unique("personal_sap_tenant_cod_sap_key").on(table.tenantId, table.codSap),
]);

export const ajustesDescanso = pgTable("ajustes_descanso", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	personalId: uuid("personal_id").notNull(),
	diasAjuste: numeric("dias_ajuste", { precision: 5, scale: 1 }).notNull(),
	motivo: text().notNull(),
	registradoPor: uuid("registrado_por").notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('ajustes_descanso', table.tenantId, table.id, [[table.personalId, personal.id, personal.tenantId]]),
	indiceTenant('ajustes_descanso', table.tenantId),
	foreignKey({
		columns: [table.personalId],
		foreignColumns: [personal.id],
		name: "ajustes_descanso_personal_id_fkey"
	}).onDelete("cascade"),
	foreignKey({
		columns: [table.registradoPor],
		foreignColumns: [usuarios.id],
		name: "ajustes_descanso_registrado_por_fkey"
	}).onDelete("restrict"),
]);
