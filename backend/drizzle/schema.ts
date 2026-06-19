import { pgTable, unique, uuid, varchar, text, boolean, timestamp, foreignKey, index, jsonb, smallint, numeric, date, integer, check, time, pgEnum } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"

export const disponibilidadPersonal = pgEnum("disponibilidad_personal", ['disponible', 'asignado', 'descanso', 'ausente', 'inactivo'])
export const estadoAptitud = pgEnum("estado_aptitud", ['apto', 'apto_con_restricciones', 'no_apto'])
export const estadoAusencia = pgEnum("estado_ausencia", ['pendiente', 'aprobada', 'rechazada'])
export const estadoCalibracion = pgEnum("estado_calibracion", ['vigente', 'por_vencer', 'vencida', 'sin_certificado'])
export const estadoEmo = pgEnum("estado_emo", ['vigente', 'por_vencer', 'vencido'])
export const estadoFicha = pgEnum("estado_ficha", ['borrador', 'completa', 'sincronizada', 'con_incidencia'])
export const estadoInforme = pgEnum("estado_informe", ['borrador', 'en_revision', 'aprobado'])
export const estadoOperatividad = pgEnum("estado_operatividad", ['operativo', 'inoperativo', 'en_mantenimiento', 'pendiente_revision'])
export const estadoProyecto = pgEnum("estado_proyecto", ['en_planificacion', 'activo', 'reprogramado', 'completado', 'cerrado'])
export const estadoSync = pgEnum("estado_sync", ['pendiente', 'procesado', 'error', 'descartado'])
export const fuenteEmo = pgEnum("fuente_emo", ['manual', 'sistema_externo'])
export const rolFirmante = pgEnum("rol_firmante", ['trabajador_evaluado', 'soma', 'monitorista', 'cliente'])
export const tipoAusencia = pgEnum("tipo_ausencia", ['permiso', 'enfermedad', 'vacaciones', 'emergencia'])
export const tipoBloqueCronograma = pgEnum("tipo_bloque_cronograma", ['traslado', 'induccion', 'campo', 'gabinete'])
export const tipoCambioProyecto = pgEnum("tipo_cambio_proyecto", ['edicion_basica', 'reprogramacion'])
export const tipoDiaCronograma = pgEnum("tipo_dia_cronograma", ['campo', 'traslado', 'induccion', 'gabinete', 'descanso'])
export const tipoInforme = pgEnum("tipo_informe", ['tecnico_campo', 'reporte_mensual'])
export const ubicacionEquipo = pgEnum("ubicacion_equipo", ['en_oficina', 'asignado_proyecto', 'en_mantenimiento', 'extraviado'])


export const roles = pgTable("roles", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	nombre: varchar({ length: 50 }).notNull(),
	etiqueta: varchar({ length: 100 }).notNull(),
	descripcion: text(),
	activo: boolean().default(true).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	unique("roles_nombre_key").on(table.nombre),
]);

export const rolesPermisos = pgTable("roles_permisos", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	rolId: uuid("rol_id").notNull(),
	permisoId: uuid("permiso_id").notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.rolId],
			foreignColumns: [roles.id],
			name: "roles_permisos_rol_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.permisoId],
			foreignColumns: [permisos.id],
			name: "roles_permisos_permiso_id_fkey"
		}).onDelete("cascade"),
	unique("roles_permisos_rol_id_permiso_id_key").on(table.permisoId, table.rolId),
]);

export const permisos = pgTable("permisos", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	modulo: varchar({ length: 80 }).notNull(),
	accion: varchar({ length: 80 }).notNull(),
	descripcion: text(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	unique("permisos_modulo_accion_key").on(table.accion, table.modulo),
]);

export const sesiones = pgTable("sesiones", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	usuarioId: uuid("usuario_id").notNull(),
	tokenHash: varchar("token_hash", { length: 255 }).notNull(),
	ipOrigen: varchar("ip_origen", { length: 45 }),
	userAgent: text("user_agent"),
	activa: boolean().default(true).notNull(),
	expiraEn: timestamp("expira_en", { withTimezone: true, mode: 'string' }).notNull(),
	creadaEn: timestamp("creada_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	cerradaEn: timestamp("cerrada_en", { withTimezone: true, mode: 'string' }),
}, (table) => [
	index("idx_sesiones_expira").using("btree", table.expiraEn.asc().nullsLast().op("timestamptz_ops")).where(sql`(activa = true)`),
	index("idx_sesiones_usuario").using("btree", table.usuarioId.asc().nullsLast().op("bool_ops"), table.activa.asc().nullsLast().op("bool_ops")),
	foreignKey({
			columns: [table.usuarioId],
			foreignColumns: [usuarios.id],
			name: "sesiones_usuario_id_fkey"
		}).onDelete("cascade"),
	unique("sesiones_token_hash_key").on(table.tokenHash),
]);

export const auditoriaAcciones = pgTable("auditoria_acciones", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	usuarioId: uuid("usuario_id"),
	accion: varchar({ length: 100 }).notNull(),
	tablaAfectada: varchar("tabla_afectada", { length: 100 }),
	registroId: uuid("registro_id"),
	datosAntes: jsonb("datos_antes"),
	datosDespues: jsonb("datos_despues"),
	ipOrigen: varchar("ip_origen", { length: 45 }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_auditoria_tabla").using("btree", table.tablaAfectada.asc().nullsLast().op("text_ops"), table.registroId.asc().nullsLast().op("uuid_ops")),
	index("idx_auditoria_usuario").using("btree", table.usuarioId.asc().nullsLast().op("uuid_ops"), table.createdAt.desc().nullsFirst().op("timestamptz_ops")),
	foreignKey({
			columns: [table.usuarioId],
			foreignColumns: [usuarios.id],
			name: "auditoria_acciones_usuario_id_fkey"
		}).onDelete("set null"),
]);

export const usuarios = pgTable("usuarios", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	rolId: uuid("rol_id").notNull(),
	nombres: varchar({ length: 100 }).notNull(),
	apellidos: varchar({ length: 100 }).notNull(),
	email: varchar({ length: 150 }).notNull(),
	passwordHash: varchar("password_hash", { length: 255 }).notNull(),
	activo: boolean().default(true).notNull(),
	ultimoAcceso: timestamp("ultimo_acceso", { withTimezone: true, mode: 'string' }),
	intentosFallidos: smallint("intentos_fallidos").default(0).notNull(),
	bloqueadoHasta: timestamp("bloqueado_hasta", { withTimezone: true, mode: 'string' }),
	tokenReset: varchar("token_reset", { length: 255 }),
	tokenResetExpira: timestamp("token_reset_expira", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	personalId: uuid("personal_id"),
}, (table) => [
	index("idx_usuarios_personal").using("btree", table.personalId.asc().nullsLast().op("uuid_ops")),
	index("idx_usuarios_rol").using("btree", table.rolId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.rolId],
			foreignColumns: [roles.id],
			name: "usuarios_rol_id_fkey"
		}),
	foreignKey({
			columns: [table.personalId],
			foreignColumns: [personal.id],
			name: "usuarios_personal_id_fkey"
		}).onDelete("set null"),
	unique("usuarios_email_key").on(table.email),
	unique("usuarios_personal_id_key").on(table.personalId),
]);

export const personal = pgTable("personal", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	dni: varchar({ length: 15 }).notNull(),
	nombres: varchar({ length: 100 }).notNull(),
	apellidos: varchar({ length: 100 }).notNull(),
	cargo: varchar({ length: 100 }),
	disponibilidad: disponibilidadPersonal().default('disponible').notNull(),
	diasDescansoAcumulados: numeric("dias_descanso_acumulados", { precision: 5, scale:  1 }).default('0').notNull(),
	fechaRetornoEstimada: date("fecha_retorno_estimada"),
	activo: boolean().default(true).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_personal_disponibilidad").using("btree", table.disponibilidad.asc().nullsLast().op("enum_ops")).where(sql`(activo = true)`),
	unique("personal_dni_key").on(table.dni),
]);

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
	refExternaId: varchar("ref_externa_id", { length: 100 }).notNull(),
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

export const clientes = pgTable("clientes", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	razonSocial: varchar("razon_social", { length: 300 }).notNull(),
	ruc: varchar({ length: 20 }),
	contacto: varchar({ length: 150 }),
	email: varchar({ length: 150 }),
	telefono: varchar({ length: 30 }),
	activo: boolean().default(true).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	unique("clientes_ruc_key").on(table.ruc),
]);

export const proyectos = pgTable("proyectos", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	codigo: varchar({ length: 50 }),
	nombre: varchar({ length: 300 }).notNull(),
	clienteId: uuid("cliente_id").notNull(),
	sedeMineraId: uuid("sede_minera_id").notNull(),
	tipoServicio: varchar("tipo_servicio", { length: 150 }),
	fechaInicio: date("fecha_inicio").notNull(),
	fechaFin: date("fecha_fin").notNull(),
	estado: estadoProyecto().default('en_planificacion').notNull(),
	sustentoDocUrl: varchar("sustento_doc_url", { length: 500 }),
	sustentoDocNombre: varchar("sustento_doc_nombre", { length: 255 }),
	alertaFacturacion: boolean("alerta_facturacion").default(false).notNull(),
	creadoPor: uuid("creado_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_proyectos_estado").using("btree", table.estado.asc().nullsLast().op("enum_ops")).where(sql`(estado <> ALL (ARRAY['completado'::estado_proyecto, 'cerrado'::estado_proyecto]))`),
	index("idx_proyectos_fechas").using("btree", table.fechaInicio.asc().nullsLast().op("date_ops"), table.fechaFin.asc().nullsLast().op("date_ops")),
	foreignKey({
			columns: [table.clienteId],
			foreignColumns: [clientes.id],
			name: "proyectos_cliente_id_fkey"
		}),
	foreignKey({
			columns: [table.sedeMineraId],
			foreignColumns: [sedesMineras.id],
			name: "proyectos_sede_minera_id_fkey"
		}),
	foreignKey({
			columns: [table.creadoPor],
			foreignColumns: [usuarios.id],
			name: "proyectos_creado_por_fkey"
		}).onDelete("set null"),
	unique("proyectos_codigo_key").on(table.codigo),
	check("proyectos_check", sql`fecha_fin >= fecha_inicio`),
]);

export const sedesMineras = pgTable("sedes_mineras", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	nombre: varchar({ length: 200 }).notNull(),
	ubicacion: varchar({ length: 300 }),
	diasTraslado: smallint("dias_traslado").default(0).notNull(),
	diasInduccion: smallint("dias_induccion").default(0).notNull(),
	activa: boolean().default(true).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	unique("sedes_mineras_nombre_key").on(table.nombre),
]);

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

export const proyectoPersonal = pgTable("proyecto_personal", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	personalId: uuid("personal_id").notNull(),
	rolEnProyecto: varchar("rol_en_proyecto", { length: 100 }),
	fechaAsignacion: date("fecha_asignacion").notNull(),
	fechaDesasignacion: date("fecha_desasignacion"),
	asignadoPor: uuid("asignado_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_proy_personal_activo").using("btree", table.proyectoId.asc().nullsLast().op("uuid_ops"), table.personalId.asc().nullsLast().op("uuid_ops")).where(sql`(fecha_desasignacion IS NULL)`),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectos.id],
			name: "proyecto_personal_proyecto_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.personalId],
			foreignColumns: [personal.id],
			name: "proyecto_personal_personal_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.asignadoPor],
			foreignColumns: [usuarios.id],
			name: "proyecto_personal_asignado_por_fkey"
		}).onDelete("set null"),
]);

export const proyectoEquipos = pgTable("proyecto_equipos", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	equipoId: uuid("equipo_id").notNull(),
	fechaAsignacion: date("fecha_asignacion").notNull(),
	fechaDevolucion: date("fecha_devolucion"),
	asignadoPor: uuid("asignado_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_proy_equipos_activo").using("btree", table.proyectoId.asc().nullsLast().op("uuid_ops"), table.equipoId.asc().nullsLast().op("uuid_ops")).where(sql`(fecha_devolucion IS NULL)`),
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
]);

export const cronogramaBloques = pgTable("cronograma_bloques", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	tipoBloque: tipoBloqueCronograma("tipo_bloque").notNull(),
	fechaInicio: date("fecha_inicio").notNull(),
	fechaFin: date("fecha_fin").notNull(),
	orden: smallint().notNull(),
	notas: text(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectos.id],
			name: "cronograma_bloques_proyecto_id_fkey"
		}).onDelete("cascade"),
	check("cronograma_bloques_check", sql`fecha_fin >= fecha_inicio`),
]);

export const cronogramaDias = pgTable("cronograma_dias", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	fecha: date().notNull(),
	tipoDia: tipoDiaCronograma("tipo_dia").notNull(),
	notas: text(),
	registradoPor: uuid("registrado_por"),
	regimenId: uuid("regimen_id"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_cronograma_dias_proy").using("btree", table.proyectoId.asc().nullsLast().op("date_ops"), table.tipoDia.asc().nullsLast().op("date_ops"), table.fecha.asc().nullsLast().op("date_ops")),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectos.id],
			name: "cronograma_dias_proyecto_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.registradoPor],
			foreignColumns: [usuarios.id],
			name: "cronograma_dias_registrado_por_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.regimenId],
			foreignColumns: [regimenesLaborales.id],
			name: "cronograma_dias_regimen_id_fkey"
		}).onDelete("set null"),
	unique("cronograma_dias_proyecto_id_fecha_tipo_dia_key").on(table.fecha, table.proyectoId, table.tipoDia),
]);

export const regimenesLaborales = pgTable("regimenes_laborales", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	codigo: varchar({ length: 20 }).notNull(),
	nombre: varchar({ length: 100 }).notNull(),
	diasTrabajo: smallint("dias_trabajo").notNull(),
	diasDescanso: smallint("dias_descanso").notNull(),
	descripcion: text(),
	activo: boolean().default(true).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	unique("regimenes_laborales_codigo_key").on(table.codigo),
]);

export const proyectoMetasMonitoreo = pgTable("proyecto_metas_monitoreo", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	agenteId: uuid("agente_id").notNull(),
	puntosRequeridos: smallint("puntos_requeridos").notNull(),
	metaPuntosPorDia: numeric("meta_puntos_por_dia", { precision: 5, scale:  2 }),
	diasCampoEstimados: numeric("dias_campo_estimados", { precision: 6, scale:  2 }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectos.id],
			name: "proyecto_metas_monitoreo_proyecto_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.agenteId],
			foreignColumns: [agentesMonitoreo.id],
			name: "proyecto_metas_monitoreo_agente_id_fkey"
		}),
	unique("proyecto_metas_monitoreo_proyecto_id_agente_id_key").on(table.agenteId, table.proyectoId),
	check("proyecto_metas_monitoreo_puntos_requeridos_check", sql`puntos_requeridos >= 0`),
]);

export const agentesMonitoreo = pgTable("agentes_monitoreo", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	nombre: varchar({ length: 150 }).notNull(),
	descripcion: text(),
	metaPuntosPorDia: numeric("meta_puntos_por_dia", { precision: 5, scale:  2 }).default('5').notNull(),
	activo: boolean().default(true).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	unique("agentes_monitoreo_nombre_key").on(table.nombre),
]);

export const proyectosHistorial = pgTable("proyectos_historial", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	tipoCambio: tipoCambioProyecto("tipo_cambio").notNull(),
	campoModificado: varchar("campo_modificado", { length: 100 }),
	valorAnterior: text("valor_anterior"),
	valorNuevo: text("valor_nuevo"),
	motivo: text(),
	estadoAnterior: varchar("estado_anterior", { length: 50 }),
	estadoNuevo: varchar("estado_nuevo", { length: 50 }),
	fechaInicioAnterior: date("fecha_inicio_anterior"),
	fechaFinAnterior: date("fecha_fin_anterior"),
	registradoPor: uuid("registrado_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectos.id],
			name: "proyectos_historial_proyecto_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.registradoPor],
			foreignColumns: [usuarios.id],
			name: "proyectos_historial_registrado_por_fkey"
		}).onDelete("set null"),
]);

export const fichasMonitoreo = pgTable("fichas_monitoreo", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	personalId: uuid("personal_id").notNull(),
	equipoId: uuid("equipo_id").notNull(),
	agenteId: uuid("agente_id").notNull(),
	fechaCampo: date("fecha_campo").notNull(),
	horaInicio: time("hora_inicio").notNull(),
	horaFin: time("hora_fin").notNull(),
	dniEvaluado: varchar("dni_evaluado", { length: 15 }).notNull(),
	nombreEvaluado: varchar("nombre_evaluado", { length: 200 }).notNull(),
	puestoEvaluado: varchar("puesto_evaluado", { length: 150 }),
	areaEvaluado: varchar("area_evaluado", { length: 150 }),
	valorMin: numeric("valor_min", { precision: 10, scale:  4 }),
	valorMax: numeric("valor_max", { precision: 10, scale:  4 }),
	valorPico: numeric("valor_pico", { precision: 10, scale:  4 }),
	valorTwa: numeric("valor_twa", { precision: 10, scale:  4 }),
	unidad: varchar({ length: 30 }).notNull(),
	limitePermisible: numeric("limite_permisible", { precision: 10, scale:  4 }),
	superaLimite: boolean("supera_limite").default(false).notNull(),
	puntoMonitoreo: varchar("punto_monitoreo", { length: 200 }),
	estado: estadoFicha().default('borrador').notNull(),
	pendienteOffline: boolean("pendiente_offline").default(false).notNull(),
	notasCampo: text("notas_campo"),
	creadoPor: uuid("creado_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_fichas_offline").using("btree", table.pendienteOffline.asc().nullsLast().op("bool_ops")).where(sql`(pendiente_offline = true)`),
	index("idx_fichas_personal").using("btree", table.personalId.asc().nullsLast().op("date_ops"), table.fechaCampo.asc().nullsLast().op("uuid_ops")),
	index("idx_fichas_proyecto_fecha").using("btree", table.proyectoId.asc().nullsLast().op("date_ops"), table.fechaCampo.asc().nullsLast().op("uuid_ops"), table.agenteId.asc().nullsLast().op("date_ops")),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectos.id],
			name: "fichas_monitoreo_proyecto_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.personalId],
			foreignColumns: [personal.id],
			name: "fichas_monitoreo_personal_id_fkey"
		}),
	foreignKey({
			columns: [table.equipoId],
			foreignColumns: [equipos.id],
			name: "fichas_monitoreo_equipo_id_fkey"
		}),
	foreignKey({
			columns: [table.agenteId],
			foreignColumns: [agentesMonitoreo.id],
			name: "fichas_monitoreo_agente_id_fkey"
		}),
	foreignKey({
			columns: [table.creadoPor],
			foreignColumns: [usuarios.id],
			name: "fichas_monitoreo_creado_por_fkey"
		}).onDelete("set null"),
	check("fichas_monitoreo_check", sql`hora_fin > hora_inicio`),
]);

export const fichaArchivosEquipo = pgTable("ficha_archivos_equipo", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	fichaId: uuid("ficha_id").notNull(),
	equipoId: uuid("equipo_id").notNull(),
	archivoUrl: varchar("archivo_url", { length: 500 }).notNull(),
	archivoNombre: varchar("archivo_nombre", { length: 255 }).notNull(),
	formato: varchar({ length: 50 }),
	extraccionOk: boolean("extraccion_ok").default(false).notNull(),
	valorMinExtraido: numeric("valor_min_extraido", { precision: 10, scale:  4 }),
	valorMaxExtraido: numeric("valor_max_extraido", { precision: 10, scale:  4 }),
	valorTwaExtraido: numeric("valor_twa_extraido", { precision: 10, scale:  4 }),
	graficaUrl: varchar("grafica_url", { length: 500 }),
	alertaLimite: boolean("alerta_limite").default(false).notNull(),
	errorExtraccion: text("error_extraccion"),
	subidoPor: uuid("subido_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.fichaId],
			foreignColumns: [fichasMonitoreo.id],
			name: "ficha_archivos_equipo_ficha_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.equipoId],
			foreignColumns: [equipos.id],
			name: "ficha_archivos_equipo_equipo_id_fkey"
		}),
	foreignKey({
			columns: [table.subidoPor],
			foreignColumns: [usuarios.id],
			name: "ficha_archivos_equipo_subido_por_fkey"
		}).onDelete("set null"),
]);

export const fichaFotos = pgTable("ficha_fotos", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	fichaId: uuid("ficha_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	fechaCampo: date("fecha_campo").notNull(),
	fotoUrl: varchar("foto_url", { length: 500 }).notNull(),
	fotoNombre: varchar("foto_nombre", { length: 255 }),
	orden: smallint().default(1).notNull(),
	incluirInforme: boolean("incluir_informe").default(true).notNull(),
	subidoPor: uuid("subido_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.fichaId],
			foreignColumns: [fichasMonitoreo.id],
			name: "ficha_fotos_ficha_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectos.id],
			name: "ficha_fotos_proyecto_id_fkey"
		}),
	foreignKey({
			columns: [table.subidoPor],
			foreignColumns: [usuarios.id],
			name: "ficha_fotos_subido_por_fkey"
		}).onDelete("set null"),
]);

export const fichaFirmas = pgTable("ficha_firmas", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	fichaId: uuid("ficha_id").notNull(),
	rolFirmante: rolFirmante("rol_firmante").notNull(),
	nombreFirmante: varchar("nombre_firmante", { length: 200 }),
	dniFirmante: varchar("dni_firmante", { length: 15 }),
	firmaImagenUrl: varchar("firma_imagen_url", { length: 500 }),
	estadoFirma: varchar("estado_firma", { length: 20 }).default('capturada').notNull(),
	firmadoEn: timestamp("firmado_en", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.fichaId],
			foreignColumns: [fichasMonitoreo.id],
			name: "ficha_firmas_ficha_id_fkey"
		}).onDelete("cascade"),
	unique("ficha_firmas_ficha_id_rol_firmante_key").on(table.fichaId, table.rolFirmante),
	check("ficha_firmas_estado_firma_check", sql`(estado_firma)::text = ANY ((ARRAY['capturada'::character varying, 'pendiente'::character varying])::text[])`),
]);

export const informes = pgTable("informes", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	tipoInforme: tipoInforme("tipo_informe").notNull(),
	titulo: varchar({ length: 300 }).notNull(),
	periodoInicio: date("periodo_inicio"),
	periodoFin: date("periodo_fin"),
	estado: estadoInforme().default('borrador').notNull(),
	versionActual: smallint("version_actual").default(1).notNull(),
	aprobadoPor: uuid("aprobado_por"),
	aprobadoEn: timestamp("aprobado_en", { withTimezone: true, mode: 'string' }),
	generadoPor: uuid("generado_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("idx_informes_proyecto").using("btree", table.proyectoId.asc().nullsLast().op("enum_ops"), table.tipoInforme.asc().nullsLast().op("uuid_ops"), table.estado.asc().nullsLast().op("enum_ops")),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectos.id],
			name: "informes_proyecto_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.aprobadoPor],
			foreignColumns: [usuarios.id],
			name: "informes_aprobado_por_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.generadoPor],
			foreignColumns: [usuarios.id],
			name: "informes_generado_por_fkey"
		}).onDelete("set null"),
]);

export const informeVersiones = pgTable("informe_versiones", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	informeId: uuid("informe_id").notNull(),
	numeroVersion: smallint("numero_version").notNull(),
	archivoUrl: varchar("archivo_url", { length: 500 }).notNull(),
	archivoNombre: varchar("archivo_nombre", { length: 255 }).notNull(),
	formato: varchar({ length: 10 }).default('pdf').notNull(),
	estado: varchar({ length: 20 }).default('borrador').notNull(),
	notasRevision: text("notas_revision"),
	generadoPor: uuid("generado_por"),
	aprobadoPor: uuid("aprobado_por"),
	aprobadoEn: timestamp("aprobado_en", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.informeId],
			foreignColumns: [informes.id],
			name: "informe_versiones_informe_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.generadoPor],
			foreignColumns: [usuarios.id],
			name: "informe_versiones_generado_por_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.aprobadoPor],
			foreignColumns: [usuarios.id],
			name: "informe_versiones_aprobado_por_fkey"
		}).onDelete("set null"),
	unique("informe_versiones_informe_id_numero_version_key").on(table.informeId, table.numeroVersion),
	check("informe_versiones_formato_check", sql`(formato)::text = ANY ((ARRAY['pdf'::character varying, 'docx'::character varying])::text[])`),
	check("informe_versiones_estado_check", sql`(estado)::text = ANY ((ARRAY['borrador'::character varying, 'aprobado'::character varying])::text[])`),
]);
