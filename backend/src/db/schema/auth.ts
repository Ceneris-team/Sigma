import { columnaTenant, indiceTenant, restriccionesTenant } from './tenant';
import { pgTable, unique, uniqueIndex, uuid, varchar, text, boolean, timestamp, foreignKey, index, integer, jsonb, smallint, numeric, date } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"
import { disponibilidadPersonal } from "./enums"
import { sedesMineras, programas } from "./proyectos"

export const roles = pgTable("roles", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	nombre: varchar({ length: 50 }).notNull(),
	etiqueta: varchar({ length: 100 }).notNull(),
	descripcion: text(),
	activo: boolean().default(true).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	/** Nombre anterior del rol (0101): un JWT con este nombre se traduce al actual. */
	alias: varchar({ length: 50 }),
}, (table) => [
	unique("roles_nombre_key").on(table.nombre),
	unique("roles_alias_key").on(table.alias),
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

// personal vive aquí para evitar dependencias circulares con usuarios
export const personal = pgTable("personal", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	dni: varchar({ length: 15 }).notNull(),
	nombres: varchar({ length: 100 }).notNull(),
	apellidos: varchar({ length: 100 }).notNull(),
	nombresCompletos: varchar("nombres_completos", { length: 200 }),
	cargo: varchar({ length: 100 }),
	areaNombre: varchar("area_nombre", { length: 150 }),
	codSap: varchar("cod_sap", { length: 50 }),
	fechaIngreso: date("fecha_ingreso"),
	subAreaNombre: varchar("sub_area_nombre", { length: 150 }),
	guardiaSap: varchar("guardia_sap", { length: 100 }),
	frente: varchar({ length: 100 }),
	proyectoRrhh: varchar("proyecto_rrhh", { length: 300 }),
	turno: varchar({ length: 100 }),
	grupo: varchar({ length: 100 }),
	grupo2: varchar("grupo_2", { length: 100 }),
	sedeId: uuid("sede_id"),
	/** Programa desde cuyo flujo simplificado se registró al trabajador. */
	programaOrigenId: uuid("programa_origen_id").notNull().$defaultFn(() => sql`NULL::uuid`),
	disponibilidad: disponibilidadPersonal().default('disponible').notNull(),
	diasDescansoAcumulados: numeric("dias_descanso_acumulados", { precision: 5, scale: 1 }).default('0').notNull(),
	saldoVacaciones: numeric("saldo_vacaciones", { precision: 5, scale: 1 }).default('0').notNull(),
	fechaRetornoEstimada: date("fecha_retorno_estimada"),
	activo: boolean().default(true).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('personal', table.tenantId, table.id, [[table.sedeId, sedesMineras.id, sedesMineras.tenantId], [table.programaOrigenId, programas.id, programas.tenantId]]),
	indiceTenant('personal', table.tenantId),
	index("idx_personal_disponibilidad").using("btree", table.disponibilidad.asc().nullsLast().op("enum_ops")).where(sql`(activo = true)`),
	index("idx_personal_sede").using("btree", table.sedeId.asc().nullsLast().op("uuid_ops")),
	unique("personal_tenant_dni_key").on(table.tenantId, table.dni),
	foreignKey({
		columns: [table.sedeId],
		foreignColumns: [sedesMineras.id],
		name: "personal_sede_id_fkey"
	}).onDelete("set null"),
	foreignKey({
		columns: [table.programaOrigenId],
		foreignColumns: [programas.id],
		name: "personal_programa_origen_id_fkey"
	}).onDelete("set null"),
]);

export const pushTokens = pgTable("push_tokens", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	usuarioId: uuid("usuario_id").notNull(),
	token: varchar({ length: 500 }).notNull(),
	plataforma: varchar({ length: 20 }).notNull().default('fcm'),
	dispositivo: varchar({ length: 200 }),
	activo: boolean().notNull().default(true),
	ultimoEnvioEn: timestamp("ultimo_envio_en", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
		columns: [table.usuarioId],
		foreignColumns: [usuarios.id],
		name: "push_tokens_usuario_id_fkey"
	}).onDelete("cascade"),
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
	// Programa (espacio) al que pertenece el usuario. Ver 0048_usuarios_programa.sql
	programaId: uuid("programa_id"),
	// Firma propia (gabinetista, luego administrador de contrato) para el PDF de
	// Cerro Verde exportado. Ver 0059_usuarios_firma.sql
	firmaImagenUrl: varchar("firma_imagen_url", { length: 300 }),
	// Trabaja como monitorista Y gabinetista a la vez. Lo activa el líder de
	// proyecto o el supervisor desde "Equipo de trabajo".
	// Ver 0066_rol_supervisor_y_usuarios_hibrido.sql
	hibrido: boolean().default(false).notNull(),
	// Quién activó el modo híbrido vigente y cuándo. Ambas se limpian al quitarlo.
	// La FK usuarios_hibrido_asignado_por_fkey → usuarios(id) existe en BD (0067);
	// no se declara aquí porque una auto-referencia degrada la inferencia de tipos.
	// Ver 0067_usuarios_hibrido_asignacion.sql
	hibridoAsignadoPor: uuid("hibrido_asignado_por"),
	hibridoAsignadoEn: timestamp("hibrido_asignado_en", { withTimezone: true, mode: 'string' }),
	// Duración elegida al activar el híbrido y cuándo vence. El cron de
	// expiración lo apaga solo al pasar `hibridoExpiraEn`. Ver 0068_usuarios_hibrido_vigencia.sql
	hibridoExpiraEn: timestamp("hibrido_expira_en", { withTimezone: true, mode: 'string' }),
	hibridoDuracionCantidad: smallint("hibrido_duracion_cantidad"),
	hibridoDuracionUnidad: varchar("hibrido_duracion_unidad", { length: 10 }),
	// Sube cada vez que cambian el rol o las membresías. Viaja dentro del JWT y
	// se compara en cada petición, así un cambio de rol deja de tardar las 8
	// horas que dura el token. Ver 0091_usuarios_permisos_version.sql
	permisosVersion: integer("permisos_version").default(1).notNull(),
    // HU-19: un JWT emitido antes de esta marca ya no vale (cerrar todas las
    // sesiones, restablecer la contraseña). Ver 0123_sesiones_refresh_rotativo.sql
    sesionesRevocadasEn: timestamp('sesiones_revocadas_en', {
      withTimezone: true,
      mode: 'string',
    }),
}, (table) => [
	index("idx_usuarios_personal").using("btree", table.personalId.asc().nullsLast().op("uuid_ops")),
	index("idx_usuarios_programa").using("btree", table.programaId.asc().nullsLast().op("uuid_ops")),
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
	// La FK usuarios_programa_id_fkey → programas(id) existe en BD (0048), pero no
	// se declara aquí: usuarios ↔ programas formaría un ciclo de tipos entre
	// schemas que degrada la inferencia de drizzle a `any`.
	unique("usuarios_email_key").on(table.email),
	unique("usuarios_personal_id_key").on(table.personalId),
]);

/**
 * Rol de un usuario DENTRO de un programa. Ver 0090_usuario_programa_rol.sql.
 *
 * Mientras el código siga leyendo `usuarios.rol_id`, las dos se mantienen
 * sincronizadas y esta tabla es un espejo. Existe para que la misma persona
 * pueda ser gabinetista en un programa y líder de proyecto en otro, que
 * con un solo `rol_id` global no se puede representar.
 *
 * El owner NO tiene fila: su `programa_id` es NULL porque entra en todos. Quien
 * resuelva el rol efectivo cae a `usuarios.rol_id` si no encuentra membresía.
 */
export const usuarioProgramaRol = pgTable("usuario_programa_rol", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	usuarioId: uuid("usuario_id").notNull(),
	programaId: uuid("programa_id").notNull().$defaultFn(() => sql`NULL::uuid`),
	rolId: uuid("rol_id").notNull(),
	/** Membresía vigente. El estado de la cuenta es `usuarios.activo`, aparte. */
	activo: boolean().default(true).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('usuario_programa_rol', table.tenantId, table.id, [[table.programaId, programas.id, programas.tenantId]]),
	indiceTenant('usuario_programa_rol', table.tenantId),
	index("idx_usuario_programa_rol_usuario").using("btree", table.usuarioId.asc().nullsLast().op("uuid_ops")).where(sql`(activo = true)`),
	// Índice único, no constraint: así lo crea 0090 (CREATE UNIQUE INDEX es
	// idempotente y un ADD CONSTRAINT no lo sería).
	uniqueIndex("usuario_programa_rol_usuario_programa_key").using("btree", table.usuarioId.asc().nullsLast().op("uuid_ops"), table.programaId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
		columns: [table.usuarioId],
		foreignColumns: [usuarios.id],
		name: "usuario_programa_rol_usuario_id_fkey"
	}).onDelete("cascade"),
	foreignKey({
		columns: [table.rolId],
		foreignColumns: [roles.id],
		name: "usuario_programa_rol_rol_id_fkey"
	}),
	// La FK usuario_programa_rol_programa_id_fkey → programas(id) existe en BD
	// (0090). No se declara aquí por lo mismo que en `usuarios.programa_id`: el
	// ciclo de tipos entre schemas degrada la inferencia de drizzle a `any`.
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
    // HU-19 refresh rotativo. Ver 0123_sesiones_refresh_rotativo.sql y
    // modules/auth/sesiones.ts.
    tokenHashAnterior: varchar('token_hash_anterior', { length: 255 }),
    rotadaEn: timestamp('rotada_en', { withTimezone: true, mode: 'string' }),
    ultimoUsoEn: timestamp('ultimo_uso_en', {
      withTimezone: true,
      mode: 'string',
    }),
    expiraAbsolutaEn: timestamp('expira_absoluta_en', {
      withTimezone: true,
      mode: 'string',
    }),
    // Espacio activo de la sesión. Sin FK declarada, por lo mismo que `usuarios.programa_id`.
    programaId: uuid('programa_id'),
    motivoCierre: varchar('motivo_cierre', { length: 30 }),
}, (table) => [
	index("idx_sesiones_expira").using("btree", table.expiraEn.asc().nullsLast().op("timestamptz_ops")).where(sql`(activa = true)`),
	index("idx_sesiones_usuario").using("btree", table.usuarioId.asc().nullsLast().op("uuid_ops"), table.activa.asc().nullsLast().op("bool_ops")),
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
