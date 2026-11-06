import { fichasMonitoreo } from './monitoreo';
import { columnaTenant, indiceTenant, restriccionesTenant } from './tenant';
import { pgTable, uuid, varchar, text, boolean, smallint, timestamp, primaryKey, check } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"
import { roles } from "./auth"
import { agentesMonitoreo, programas } from "./proyectos"

/**
 * Configuración de espacios (Fase 2, migraciones 0092, 0094, 0095 y 0096).
 * `modulos` es el catálogo de la plataforma; las tablas `programa_*` son lo
 * que cada programa tiene encendido.
 */

export const modulos = pgTable("modulos", {
	clave: varchar({ length: 60 }).primaryKey().notNull(),
	etiqueta: varchar({ length: 100 }).notNull(),
	descripcion: text(),
	icono: varchar({ length: 60 }),
	/** Segmento de ruta, no la URL completa: la app lo monta bajo /espacios/[codigo]/[ruta_base]. */
	rutaBase: varchar("ruta_base", { length: 100 }),
	orden: smallint().default(0).notNull(),
	/** Ningún programa puede apagarlo. */
	esCore: boolean("es_core").default(false).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
});

export const moduloDependencias = pgTable("modulo_dependencias", {
	moduloClave: varchar("modulo_clave", { length: 60 }).notNull().references(() => modulos.clave, { onDelete: 'cascade' }),
	requiereClave: varchar("requiere_clave", { length: 60 }).notNull().references(() => modulos.clave, { onDelete: 'cascade' }),
}, (table) => [
	primaryKey({ columns: [table.moduloClave, table.requiereClave] }),
	check("modulo_dependencias_no_reflexiva", sql`modulo_clave <> requiere_clave`),
]);

export const programaModulos = pgTable("programa_modulos", {
	tenantId: columnaTenant(),
	programaId: uuid("programa_id").notNull().references(() => programas.id, { onDelete: 'cascade' }),
	moduloClave: varchar("modulo_clave", { length: 60 }).notNull().references(() => modulos.clave, { onDelete: 'cascade' }),
	activo: boolean().default(false).notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('programa_modulos', table.tenantId, undefined, [[table.programaId, programas.id, programas.tenantId]]),
	indiceTenant('programa_modulos', table.tenantId),
	primaryKey({ columns: [table.programaId, table.moduloClave] }),
]);

export const programaRolModulos = pgTable("programa_rol_modulos", {
	tenantId: columnaTenant(),
	programaId: uuid("programa_id").notNull().references(() => programas.id, { onDelete: 'cascade' }),
	rolId: uuid("rol_id").notNull().references(() => roles.id, { onDelete: 'cascade' }),
	moduloClave: varchar("modulo_clave", { length: 60 }).notNull().references(() => modulos.clave, { onDelete: 'cascade' }),
	visible: boolean().default(true).notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('programa_rol_modulos', table.tenantId, undefined, [[table.programaId, programas.id, programas.tenantId]]),
	indiceTenant('programa_rol_modulos', table.tenantId),
	primaryKey({ columns: [table.programaId, table.rolId, table.moduloClave] }),
]);

/** El agente debe ser del mismo programa: lo comprueba el servicio, no la BD (ver 0095). */
export const programaAgentes = pgTable("programa_agentes", {
	tenantId: columnaTenant(),
	programaId: uuid("programa_id").notNull().references(() => programas.id, { onDelete: 'cascade' }),
	agenteId: uuid("agente_id").notNull().references(() => agentesMonitoreo.id, { onDelete: 'cascade' }),
	activo: boolean().default(true).notNull(),
	orden: smallint().default(0).notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('programa_agentes', table.tenantId, undefined, [[table.programaId, programas.id, programas.tenantId], [table.agenteId, agentesMonitoreo.id, agentesMonitoreo.tenantId]]),
	indiceTenant('programa_agentes', table.tenantId),
	primaryKey({ columns: [table.programaId, table.agenteId] }),
]);

/**
 * Avisos del panel de cada espacio (0096). Los crea el trigger
 * `trg_notificar_ficha_registrada` al insertar una ficha; el código solo los
 * lee y los marca como leídos. `leida` es del espacio, no de cada usuario.
 * Las FK a fichas y usuarios existen en la BD (ON DELETE SET NULL).
 */
export const notificacionesEspacio = pgTable("notificaciones_espacio", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	programaId: uuid("programa_id").notNull().references(() => programas.id, { onDelete: 'cascade' }),
	titulo: varchar({ length: 200 }).notNull(),
	mensaje: text().notNull(),
	fichaId: uuid("ficha_id"),
	creadaPor: uuid("creada_por"),
	leida: boolean().default(false).notNull(),
	leidaPor: uuid("leida_por"),
	leidaEn: timestamp("leida_en", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('notificaciones_espacio', table.tenantId, table.id, [[table.programaId, programas.id, programas.tenantId], [table.fichaId, fichasMonitoreo.id, fichasMonitoreo.tenantId]]),indiceTenant('notificaciones_espacio', table.tenantId)]);
