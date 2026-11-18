import { columnaTenant, indiceTenant, restriccionesTenant } from './tenant';
import { type PgTableExtraConfigValue, pgTable, uuid, varchar, text, boolean, date, smallint, integer, numeric, timestamp, foreignKey, index, uniqueIndex, unique, check, pgEnum, char, jsonb } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"
import { estadoProyecto, tipoCambioProyecto, tipoBloqueCronograma, tipoDiaCronograma, motorExport, estadoEspacio } from "./enums"
import { personal, usuarios } from "./auth"

export const clientes = pgTable("clientes", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	razonSocial: varchar("razon_social", { length: 300 }).notNull(),
	ruc: varchar({ length: 20 }),
	contacto: varchar({ length: 150 }),
	email: varchar({ length: 150 }),
	telefono: varchar({ length: 30 }),
	activo: boolean().default(true).notNull(),
	programaId: uuid('programa_id').notNull().$defaultFn(() => sql`NULL::uuid`),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('clientes', table.tenantId, table.id, [[table.programaId, programas.id, programas.tenantId]]),
	indiceTenant('clientes', table.tenantId),
	// HT-20: unicidad por dueño; el caso compartido ya no existe.
	uniqueIndex("clientes_ruc_programa_key").on(table.programaId, table.ruc),
	index("idx_clientes_programa").on(table.programaId),
]);

export const sedesMineras = pgTable("sedes_mineras", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	nombre: varchar({ length: 200 }).notNull(),
	ubicacion: varchar({ length: 300 }),
	headcount: integer().default(0).notNull(),
	diasTraslado: smallint("dias_traslado").default(0).notNull(),
	diasInduccion: smallint("dias_induccion").default(0).notNull(),
	activa: boolean().default(true).notNull(),
	programaId: uuid('programa_id').notNull().$defaultFn(() => sql`NULL::uuid`),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table): PgTableExtraConfigValue[] => [
	...restriccionesTenant('sedes_mineras', table.tenantId, table.id, [[table.programaId, programas.id, programas.tenantId]]),
	indiceTenant('sedes_mineras', table.tenantId),
	uniqueIndex("sedes_mineras_nombre_programa_key").on(table.programaId, table.nombre),
	index("idx_sedes_mineras_programa").on(table.programaId),
	check("sedes_mineras_headcount_check", sql`headcount >= 0`),
]);

export const sedesConfigMensual = pgTable("sedes_config_mensual", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	sedeMineraId: uuid("sede_minera_id").notNull(),
	anioMes: char("anio_mes", { length: 7 }).notNull(),
	headcount: integer().default(0).notNull(),
	diasTraslado: smallint("dias_traslado").default(0).notNull(),
	diasInduccion: smallint("dias_induccion").default(0).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('sedes_config_mensual', table.tenantId, table.id, [[table.sedeMineraId, sedesMineras.id, sedesMineras.tenantId]]),
	indiceTenant('sedes_config_mensual', table.tenantId),
	foreignKey({
		columns: [table.sedeMineraId],
		foreignColumns: [sedesMineras.id],
		name: "sedes_config_mensual_sede_minera_id_fkey"
	}).onDelete("cascade"),
	unique("sedes_config_mensual_sede_mes_key").on(table.sedeMineraId, table.anioMes),
	index("idx_sedes_config_mensual_mes").using("btree", table.anioMes.asc().nullsLast().op("bpchar_ops")),
	check("sedes_config_mensual_anio_mes_check", sql`anio_mes ~ '^[0-9]{4}-[0-9]{2}$'`),
	check("sedes_config_mensual_headcount_check", sql`headcount >= 0`),
	check("sedes_config_mensual_dias_traslado_check", sql`dias_traslado >= 0`),
	check("sedes_config_mensual_dias_induccion_check", sql`dias_induccion >= 0`),
]);

export const tipoReferenciaAgente = pgEnum("tipo_referencia_agente", ['puesto', 'area', 'fuente']);

export const agentesMonitoreo = pgTable("agentes_monitoreo", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	nombre: varchar({ length: 150 }).notNull(),
	descripcion: text(),
	metaPuntosPorDia: numeric("meta_puntos_por_dia", { precision: 5, scale: 2 }).default('5').notNull(),
	tipoReferencia: tipoReferenciaAgente("tipo_referencia").default('puesto').notNull(),
	activo: boolean().default(true).notNull(),
	/**
	 * Identificador ESTABLE del agente dentro de su programa (migración 0088).
	 * Es el slug de la ruta que ya existía: en San Martín el segmento de
	 * `/campo/<slug>`, en Cerro Verde el `id` de `AGENTES_CERRO_VERDE`. El
	 * `nombre` pasó a ser una etiqueta editable; esta es la llave con la que la
	 * Fase 4 versiona los esquemas de ficha y la Fase 5 nombra los descriptores
	 * de plantilla.
	 *
	 * Es única POR PROGRAMA, no global: el mismo concepto puede llevar clave
	 * distinta en cada uno. El caso real es `COV`, que en SM no tiene ruta y
	 * queda como `cov`, y en CV se consume desde `/inicioCV/gases-voc`. No se
	 * pueden cruzar agentes entre programas por clave, y no es un objetivo.
	 */
	clave: varchar({ length: 60 }).notNull(),
	/**
	 * @deprecated Desde la Fase 1 (0088). Discriminaba el catálogo de San Martín
	 * cuando la tabla era única para toda la plataforma y `nombre` era UNIQUE
	 * global, de modo que los agentes compartidos con Cerro Verde eran la misma
	 * fila. Ese papel lo hace ahora `programaId`. Se conserva porque 0087 la usó
	 * para repartir las filas y porque todavía la leen `agentes-catalogo.ts` y
	 * `monitoreo.controller.ts`. No usar en código nuevo.
	 */
	catalogoSanMartin: boolean("catalogo_san_martin").default(false).notNull(),
	/**
	 * Programa dueño de la fila. Tras el backfill de 0087 ya no hay NULL: cada
	 * agente pertenece a SM, a CV o a un demo. Antes, null significaba "catálogo
	 * compartido SM/CV", que es justo lo que la Fase 1 vino a eliminar.
	 */
	programaId: uuid('programa_id').notNull().$defaultFn(() => sql`NULL::uuid`),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    // HU-28 (0132): formulario del editor visual (NULL = formulario en código) y agente de la biblioteca del que se clonó.
    formularioEsquema:
      jsonb('formulario_esquema').$type<Record<string, unknown>>(),
    clonadoDe: varchar('clonado_de', { length: 60 }),
}, (table) => [
	...restriccionesTenant('agentes_monitoreo', table.tenantId, table.id, [[table.programaId, programas.id, programas.tenantId]]),
	indiceTenant('agentes_monitoreo', table.tenantId),
	// 0088 dejó atrás los dos índices parciales de 0073: existían porque
	// `programa_id` podía ser NULL y Postgres trata los NULL como distintos en
	// un UNIQUE compuesto. Sin NULL, el compuesto normal basta.
	uniqueIndex("agentes_monitoreo_programa_nombre_key").on(table.programaId, table.nombre),
	uniqueIndex("agentes_monitoreo_programa_clave_key").on(table.programaId, table.clave),
	index("idx_agentes_monitoreo_programa").on(table.programaId),
]);

export const programas = pgTable("programas", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	nombre: varchar({ length: 200 }).notNull(),
	codigo: varchar({ length: 20 }).notNull(),
	responsableUsuarioId: uuid("responsable_usuario_id"),
	ubicacion: varchar({ length: 300 }),
	activo: boolean().default(true).notNull(),
	/** Entorno de prueba: isla de datos que replica la estructura de `plantillaCodigo` (0073). */
	esDemo: boolean("es_demo").default(false).notNull(),
	/** El envío de datos al proveedor externo requiere habilitación explícita por programa. */
	iaHabilitada: boolean("ia_habilitada").default(false).notNull(),
	/**
	 * Norma con la que nacen los límites de un gas en su primera importación
	 * (0129, HU-34). Clave de `NORMAS_GASES`; NULL = el gas nace sin límites.
	 */
	normaGases: varchar("norma_gases", { length: 60 }),
	/** Código del programa del que el demo copió módulos y catálogos. */
	plantillaCodigo: varchar("plantilla_codigo", { length: 20 }),
	/**
	 * @deprecated 0098: era un enum con nombres de cliente; hoy es texto que el
	 * código ya no lee. Se borra en la fase de limpieza. Usar `presetFichaId`.
	 */
	presetFicha: varchar("preset_ficha", { length: 20 }),
	/**
	 * Preset de ficha (0098; la FK a `presets_ficha` existe en la BD). Decide
	 * el motor de exportación y la familia de pantallas. NULL = no exporta.
	 */
	presetFichaId: uuid("preset_ficha_id"),
	/**
	 * Plantilla del código de sus subproyectos (0099): `{CODIGO}` es el código
	 * del programa y `{####}` el correlativo, con tantos dígitos como `#`.
	 */
	formatoCodigoProyecto: varchar("formato_codigo_proyecto", { length: 40 }).default('{CODIGO}-{####}').notNull(),
	/** Dueño del personal con `programa_origen_id` NULL, la planilla histórica (0102). A lo sumo uno. */
	personalSinPrograma: boolean("personal_sin_programa").default(false).notNull(),
	/** Datos visuales del espacio (0093). Antes vivían en el localStorage. */
	icono: varchar({ length: 40 }).default('corporate_fare').notNull(),
	colorRgb: varchar("color_rgb", { length: 20 }).default('0, 220, 229').notNull(),
	imagenUrl: varchar("imagen_url", { length: 500 }),
	estado: estadoEspacio().default('activo').notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table): PgTableExtraConfigValue[] => [
	...restriccionesTenant('programas', table.tenantId, table.id, []),
	indiceTenant('programas', table.tenantId),
	check('programas_tenant_identidad_check', sql`tenant_id = id`),
	foreignKey({
		columns: [table.responsableUsuarioId],
		foreignColumns: [usuarios.id],
		name: "programas_responsable_usuario_id_fkey"
	}).onDelete("set null"),
	unique("programas_codigo_key").on(table.codigo),
]);

/**
 * Presets de ficha (0098). Insertar una fila activa basta para que el panel la
 * ofrezca: ningún código compara su `clave`. Lo que el código consulta es
 * `motorExport` y `firmaFinal`.
 */
export const presetsFicha = pgTable("presets_ficha", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	clave: varchar({ length: 40 }).notNull(),
	etiqueta: varchar({ length: 120 }).notNull(),
	motorExport: motorExport("motor_export").notNull(),
	/** Firma final del aprobador sobre las cadenas aprobadas (tarea 5). */
	firmaFinal: boolean("firma_final").default(false).notNull(),
	/** Programa del que se copian los catálogos al crear uno con este preset. */
	programaBaseId: uuid("programa_base_id").references(() => programas.id, { onDelete: 'set null' }),
	activo: boolean().default(true).notNull(),
	orden: smallint().default(0).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	unique("presets_ficha_clave_key").on(table.clave),
]);

/** Último correlativo de código de subproyecto usado por cada programa (0099). */
export const contadoresCodigoProyecto = pgTable("contadores_codigo_proyecto", {
	tenantId: columnaTenant(),
	programaId: uuid("programa_id").primaryKey().notNull().references(() => programas.id, { onDelete: 'cascade' }),
	ultimo: integer().default(0).notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('contadores_codigo_proyecto', table.tenantId, undefined, [[table.programaId, programas.id, programas.tenantId]]),indiceTenant('contadores_codigo_proyecto', table.tenantId)]);

export const proyectos = pgTable("proyectos", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	codigo: varchar({ length: 50 }),
	nombre: varchar({ length: 300 }).notNull(),
	clienteId: uuid("cliente_id").notNull(),
	sedeMineraId: uuid("sede_minera_id").notNull(),
	programaId: uuid('programa_id').notNull().$defaultFn(() => sql`NULL::uuid`),
	tipoServicio: varchar("tipo_servicio", { length: 150 }),
	fechaInicio: date("fecha_inicio").notNull(),
	fechaFin: date("fecha_fin").notNull(),
	diasTraslado: smallint("dias_traslado"),
	diasInduccion: smallint("dias_induccion"),
	headcount: integer(),
	estado: estadoProyecto().default('en_planificacion').notNull(),
	sustentoDocUrl: varchar("sustento_doc_url", { length: 500 }),
	sustentoDocNombre: varchar("sustento_doc_nombre", { length: 255 }),
	alertaFacturacion: boolean("alerta_facturacion").default(false).notNull(),
	puntosTotalesMonitoreo: smallint("puntos_totales_monitoreo"),
	encargadoPersonalId: uuid("encargado_personal_id"),
	puntajeLider: smallint("puntaje_lider"),
	puntajeLiderRegistradoEn: timestamp("puntaje_lider_registrado_en", { withTimezone: true, mode: 'string' }),
	puntajeLiderComentario: text("puntaje_lider_comentario"),
	puntajeLiderRegistradoPor: uuid("puntaje_lider_registrado_por"),
	creadoPor: uuid("creado_por"),
	activo: boolean().default(true).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('proyectos', table.tenantId, table.id, [[table.clienteId, clientes.id, clientes.tenantId], [table.sedeMineraId, sedesMineras.id, sedesMineras.tenantId], [table.programaId, programas.id, programas.tenantId], [table.encargadoPersonalId, personal.id, personal.tenantId]]),
	indiceTenant('proyectos', table.tenantId),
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
		columns: [table.programaId],
		foreignColumns: [programas.id],
		name: "proyectos_programa_id_fkey"
	}).onDelete("set null"),
	foreignKey({
		columns: [table.creadoPor],
		foreignColumns: [usuarios.id],
		name: "proyectos_creado_por_fkey"
	}).onDelete("set null"),
	foreignKey({
		columns: [table.encargadoPersonalId],
		foreignColumns: [personal.id],
		name: "proyectos_encargado_personal_id_fkey"
	}).onDelete("set null"),
	foreignKey({
		columns: [table.puntajeLiderRegistradoPor],
		foreignColumns: [usuarios.id],
		name: "proyectos_puntaje_lider_registrado_por_fkey"
	}).onDelete("set null"),
	unique("proyectos_codigo_key").on(table.codigo),
	check("proyectos_check", sql`fecha_fin >= fecha_inicio`),
	check("proyectos_puntaje_lider_check", sql`puntaje_lider IS NULL OR puntaje_lider BETWEEN 0 AND 5`),
	check("proyectos_headcount_check", sql`headcount IS NULL OR headcount >= 0`),
]);

export const proyectoPersonal = pgTable("proyecto_personal", {
	tenantId: columnaTenant(),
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
	...restriccionesTenant('proyecto_personal', table.tenantId, table.id, [[table.proyectoId, proyectos.id, proyectos.tenantId], [table.personalId, personal.id, personal.tenantId]]),
	indiceTenant('proyecto_personal', table.tenantId),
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

export const proyectosHistorial = pgTable("proyectos_historial", {
	tenantId: columnaTenant(),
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
	snapshotOriginal: jsonb("snapshot_original"),
	registradoPor: uuid("registrado_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('proyectos_historial', table.tenantId, table.id, [[table.proyectoId, proyectos.id, proyectos.tenantId]]),
	indiceTenant('proyectos_historial', table.tenantId),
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

export const proyectoMetasMonitoreo = pgTable("proyecto_metas_monitoreo", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	agenteId: uuid("agente_id").notNull(),
	puntosRequeridos: smallint("puntos_requeridos").notNull(),
	metaPuntosPorDia: numeric("meta_puntos_por_dia", { precision: 5, scale: 2 }),
	diasCampoEstimados: numeric("dias_campo_estimados", { precision: 6, scale: 2 }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('proyecto_metas_monitoreo', table.tenantId, table.id, [[table.proyectoId, proyectos.id, proyectos.tenantId], [table.agenteId, agentesMonitoreo.id, agentesMonitoreo.tenantId]]),
	indiceTenant('proyecto_metas_monitoreo', table.tenantId),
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

export const cronogramaBloques = pgTable("cronograma_bloques", {
	tenantId: columnaTenant(),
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
	...restriccionesTenant('cronograma_bloques', table.tenantId, table.id, [[table.proyectoId, proyectos.id, proyectos.tenantId]]),
	indiceTenant('cronograma_bloques', table.tenantId),
	foreignKey({
		columns: [table.proyectoId],
		foreignColumns: [proyectos.id],
		name: "cronograma_bloques_proyecto_id_fkey"
	}).onDelete("cascade"),
	check("cronograma_bloques_check", sql`fecha_fin >= fecha_inicio`),
]);

export const cronogramaDias = pgTable("cronograma_dias", {
	tenantId: columnaTenant(),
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
	...restriccionesTenant('cronograma_dias', table.tenantId, table.id, [[table.proyectoId, proyectos.id, proyectos.tenantId], [table.regimenId, regimenesLaborales.id, regimenesLaborales.tenantId]]),
	indiceTenant('cronograma_dias', table.tenantId),
	index("idx_cronograma_dias_proy").using("btree", table.proyectoId.asc().nullsLast().op("uuid_ops"), table.tipoDia.asc().nullsLast().op("enum_ops"), table.fecha.asc().nullsLast().op("date_ops")),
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
	unique("cronograma_dias_proyecto_id_fecha_tipo_dia_key").on(table.fecha, table.proyectoId, table.tipoDia),
]);

export const proyectoSustentos = pgTable("proyecto_sustentos", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	docUrl: varchar("doc_url", { length: 500 }).notNull(),
	docNombre: varchar("doc_nombre", { length: 255 }).notNull(),
	registradoPor: uuid("registrado_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('proyecto_sustentos', table.tenantId, table.id, [[table.proyectoId, proyectos.id, proyectos.tenantId]]),
	indiceTenant('proyecto_sustentos', table.tenantId),
	index("idx_proyecto_sustentos_proyecto").using("btree", table.proyectoId.asc().nullsLast().op("uuid_ops"), table.createdAt.desc().nullsLast()),
	foreignKey({
		columns: [table.proyectoId],
		foreignColumns: [proyectos.id],
		name: "proyecto_sustentos_proyecto_id_fkey"
	}).onDelete("cascade"),
	foreignKey({
		columns: [table.registradoPor],
		foreignColumns: [usuarios.id],
		name: "proyecto_sustentos_registrado_por_fkey"
	}).onDelete("set null"),
]);

// ─── HU-19: Catálogo de regimenes laborales (14x7, 21x7, etc.) ────────
export const regimenesLaborales = pgTable("regimenes_laborales", {
	tenantId: columnaTenant(),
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
	...restriccionesTenant('regimenes_laborales', table.tenantId, table.id, []),
	indiceTenant('regimenes_laborales', table.tenantId),
	unique("regimenes_laborales_tenant_codigo_key").on(table.tenantId, table.codigo),
]);
