import { columnaTenant, indiceTenant, restriccionesTenant } from './tenant';
import type { PlantillaResuelta } from '../../modules/plantillas-entregables/plantilla.model';
import { pgTable, uuid, varchar, text, boolean, date, numeric, smallint, integer, time, timestamp, foreignKey, index, primaryKey, unique, uniqueIndex, check, jsonb, bigint, bigserial, char, customType } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"
import { estadoFicha, estadoInforme, rolFirmante, tipoInforme } from "./enums"
import { personal, usuarios } from "./auth"
import { agenteDefinicionVersiones } from './versiones-agente';
import { proyectos, agentesMonitoreo, sedesMineras, programas } from "./proyectos"
import { equipos } from "./equipos"

export const fichasMonitoreo = pgTable("fichas_monitoreo", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	versionEdicion: integer('version_edicion').default(1).notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	personalId: uuid("personal_id"),
	vinculacionTipo: varchar("vinculacion_tipo", { length: 20 }).default('trabajador').notNull(),
	datosAgente: jsonb("datos_agente").default({}).notNull(),
	equipoId: uuid("equipo_id"),
	agenteId: uuid("agente_id").notNull(),
    /** HU-26: el trigger fija la revisión vigente en todos los caminos de captura. */
    agenteVersionId: uuid('agente_version_id')
      .notNull()
      .$defaultFn(() => sql`NULL::uuid`),
    agenteDefinicion: jsonb('agente_definicion')
      .$type<Record<string, unknown>>()
      .notNull()
      .$defaultFn(() => sql`NULL::jsonb`),
	fechaCampo: date("fecha_campo").notNull(),
	horaInicio: time("hora_inicio").notNull(),
	horaFin: time("hora_fin").notNull(),
	dniEvaluado: varchar("dni_evaluado", { length: 15 }),
	nombreEvaluado: varchar("nombre_evaluado", { length: 200 }),
	puestoEvaluado: varchar("puesto_evaluado", { length: 150 }),
	areaEvaluado: varchar("area_evaluado", { length: 150 }),
	valorMin: numeric("valor_min", { precision: 10, scale: 4 }),
	valorMax: numeric("valor_max", { precision: 10, scale: 4 }),
	valorPico: numeric("valor_pico", { precision: 10, scale: 4 }),
	valorTwa: numeric("valor_twa", { precision: 10, scale: 4 }),
	unidad: varchar({ length: 30 }).notNull(),
	limitePermisible: numeric("limite_permisible", { precision: 10, scale: 4 }),
	superaLimite: boolean("supera_limite").default(false).notNull(),
	puntoMonitoreo: varchar("punto_monitoreo", { length: 200 }),
	estado: estadoFicha().default('borrador').notNull(),
	codigoCadena: varchar("codigo_cadena", { length: 300 }),
	cadenaCustodiaId: uuid("cadena_custodia_id"),
	pendienteOffline: boolean("pendiente_offline").default(false).notNull(),
	notasCampo: text("notas_campo"),
	creadoPor: uuid("creado_por"),
	/** Aprobación independiente por ficha dentro de Informes (no confundir con `estado`, que es el flujo de revisión QA/firmas). */
	aprobadaInforme: boolean("aprobada_informe").default(false).notNull(),
	aprobadaInformePor: uuid("aprobada_informe_por"),
	aprobadaInformeEn: timestamp("aprobada_informe_en", { withTimezone: true, mode: 'string' }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	/** Correcciones manuales por columna del módulo "Base de Datos" (Cerro
	 *  Verde). Ver 0061_base_datos_overrides.sql. */
	baseDatosOverrides: jsonb("base_datos_overrides"),
	/** Trazabilidad campo→oficina (Cerro Verde, pedido de la ingeniera Jenny):
	 *  datosAgenteCampo se fija una sola vez, al crear la ficha (versión del
	 *  monitorista de campo que inició la cadena). datosAgenteOficina se
	 *  congela cada vez que alguien hace "Guardar y generar reporte" (versión
	 *  final, sin importar si luego el gabinete la edita en revisión). Ver
	 *  0063b_fichas_completado_campo_oficina.sql. */
	datosAgenteCampo: jsonb("datos_agente_campo"),
	datosAgenteOficina: jsonb("datos_agente_oficina"),
	completadoPor: uuid("completado_por"),
	fechaCompletado: timestamp("fecha_completado", { withTimezone: true, mode: 'string' }),
}, (table) => [
	...restriccionesTenant('fichas_monitoreo', table.tenantId, table.id, [[table.proyectoId, proyectos.id, proyectos.tenantId], [table.personalId, personal.id, personal.tenantId], [table.equipoId, equipos.id, equipos.tenantId], [table.agenteId, agentesMonitoreo.id, agentesMonitoreo.tenantId], [table.cadenaCustodiaId, cadenasCustodia.id, cadenasCustodia.tenantId]]),
	indiceTenant('fichas_monitoreo', table.tenantId),
    foreignKey({
      name: 'fk_ficha_version_agente_tenant',
      columns: [table.agenteVersionId, table.agenteId, table.tenantId],
      foreignColumns: [
        agenteDefinicionVersiones.id,
        agenteDefinicionVersiones.agenteId,
        agenteDefinicionVersiones.tenantId,
      ],
    }),
	index("idx_fichas_offline").using("btree", table.pendienteOffline.asc().nullsLast().op("bool_ops")).where(sql`(pendiente_offline = true)`),
	index("idx_fichas_personal").using("btree", table.personalId.asc().nullsLast().op("uuid_ops"), table.fechaCampo.asc().nullsLast().op("date_ops")),
	index("idx_fichas_proyecto_fecha").using("btree", table.proyectoId.asc().nullsLast().op("uuid_ops"), table.fechaCampo.asc().nullsLast().op("date_ops"), table.agenteId.asc().nullsLast().op("uuid_ops")),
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
	foreignKey({
		columns: [table.aprobadaInformePor],
		foreignColumns: [usuarios.id],
		name: "fichas_monitoreo_aprobada_informe_por_fkey"
	}).onDelete("set null"),
	check("fichas_monitoreo_check", sql`hora_fin > hora_inicio`),
	check('fichas_monitoreo_version_edicion_check', sql`${table.versionEdicion} > 0`),
]);

export const fichaConflictosSync = pgTable('ficha_conflictos_sync', {
  tenantId: columnaTenant(),
  id: uuid().defaultRandom().primaryKey(),
  fichaId: uuid('ficha_id').notNull(),
  intentoId: uuid('intento_id').notNull(),
  versionBase: integer('version_base').notNull(),
  versionDetectada: integer('version_detectada').notNull(),
  propuesta: jsonb().$type<Record<string, unknown>>().notNull(),
  fecha: timestamp({ withTimezone: true, mode: 'string' }).defaultNow().notNull(),
  decision: text().$type<'servidor' | 'dispositivo'>(),
  versionResuelta: integer('version_resuelta'),
  fechaResolucion: timestamp('fecha_resolucion', { withTimezone: true, mode: 'string' }),
}, (table) => [
  foreignKey({
    name: 'fk_ficha_conflictos_sync_ficha_id_tenant',
    columns: [table.fichaId, table.tenantId],
    foreignColumns: [fichasMonitoreo.id, fichasMonitoreo.tenantId],
  }).onDelete('cascade'),
  indiceTenant('ficha_conflictos_sync', table.tenantId),
  unique('uq_ficha_conflictos_sync_intento').on(table.tenantId, table.intentoId),
  check('ficha_conflictos_sync_decision_check', sql`${table.decision} IN ('servidor', 'dispositivo')`),
]);

// ── Historial de revisión de fichas (aprobar/observar/anular) ─────────────
export const historialFicha = pgTable("historial_ficha", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	fichaId: uuid("ficha_id").notNull(),
	accion: varchar({ length: 20 }).notNull(),
	usuarioId: uuid("usuario_id"),
	comentario: text(),
	fecha: timestamp({ withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('historial_ficha', table.tenantId, table.id, [[table.fichaId, fichasMonitoreo.id, fichasMonitoreo.tenantId]]),
	indiceTenant('historial_ficha', table.tenantId),
	index("idx_historial_ficha_ficha").using("btree", table.fichaId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
		columns: [table.fichaId],
		foreignColumns: [fichasMonitoreo.id],
		name: "historial_ficha_ficha_id_fkey"
	}).onDelete("cascade"),
	foreignKey({
		columns: [table.usuarioId],
		foreignColumns: [usuarios.id],
		name: "historial_ficha_usuario_id_fkey"
	}).onDelete("set null"),
	check("historial_ficha_accion_check", sql`accion IN ('aprobada', 'observada', 'anulada', 'enviada', 'editada')`),
]);

// ── Programación de evaluaciones ocupacionales (dashboard de avance) ──────
export const evaluacionesProgramadas = pgTable("evaluaciones_programadas", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	agenteId: uuid("agente_id").notNull(),
	cantidadProgramada: integer("cantidad_programada").default(0).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('evaluaciones_programadas', table.tenantId, table.id, [[table.proyectoId, proyectos.id, proyectos.tenantId], [table.agenteId, agentesMonitoreo.id, agentesMonitoreo.tenantId]]),
	indiceTenant('evaluaciones_programadas', table.tenantId),
	unique("evaluaciones_programadas_proyecto_agente_key").on(table.proyectoId, table.agenteId),
	foreignKey({
		columns: [table.proyectoId],
		foreignColumns: [proyectos.id],
		name: "evaluaciones_programadas_proyecto_id_fkey"
	}).onDelete("cascade"),
	foreignKey({
		columns: [table.agenteId],
		foreignColumns: [agentesMonitoreo.id],
		name: "evaluaciones_programadas_agente_id_fkey"
	}).onDelete("cascade"),
	check("evaluaciones_programadas_cantidad_check", sql`cantidad_programada >= 0`),
]);

export const contadoresCodigoFicha = pgTable("contadores_codigo_ficha", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	agenteId: uuid("agente_id").notNull(),
	subtipo: varchar({ length: 10 }).default('').notNull(),
	contador: integer().default(0).notNull(),
	actualizadoEn: timestamp("actualizado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('contadores_codigo_ficha', table.tenantId, table.id, [[table.proyectoId, proyectos.id, proyectos.tenantId], [table.agenteId, agentesMonitoreo.id, agentesMonitoreo.tenantId]]),
	indiceTenant('contadores_codigo_ficha', table.tenantId),
	unique("contadores_codigo_ficha_unq").on(table.proyectoId, table.agenteId, table.subtipo),
	foreignKey({
		columns: [table.proyectoId],
		foreignColumns: [proyectos.id],
		name: "contadores_codigo_ficha_proyecto_id_fkey"
	}).onDelete("cascade"),
	foreignKey({
		columns: [table.agenteId],
		foreignColumns: [agentesMonitoreo.id],
		name: "contadores_codigo_ficha_agente_id_fkey"
	}).onDelete("cascade"),
]);

export const fichaArchivosEquipo = pgTable("ficha_archivos_equipo", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	fichaId: uuid("ficha_id").notNull(),
	equipoId: uuid("equipo_id").notNull(),
	archivoUrl: varchar("archivo_url", { length: 500 }).notNull(),
	archivoNombre: varchar("archivo_nombre", { length: 255 }).notNull(),
	formato: varchar({ length: 50 }),
	extraccionOk: boolean("extraccion_ok").default(false).notNull(),
	valorMinExtraido: numeric("valor_min_extraido", { precision: 10, scale: 4 }),
	valorMaxExtraido: numeric("valor_max_extraido", { precision: 10, scale: 4 }),
	valorTwaExtraido: numeric("valor_twa_extraido", { precision: 10, scale: 4 }),
	graficaUrl: varchar("grafica_url", { length: 500 }),
	incluirGraficaInforme: boolean("incluir_grafica_informe").default(false).notNull(),
	alertaLimite: boolean("alerta_limite").default(false).notNull(),
	errorExtraccion: text("error_extraccion"),
	subidoPor: uuid("subido_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('ficha_archivos_equipo', table.tenantId, table.id, [[table.fichaId, fichasMonitoreo.id, fichasMonitoreo.tenantId], [table.equipoId, equipos.id, equipos.tenantId]]),
	indiceTenant('ficha_archivos_equipo', table.tenantId),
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
	tenantId: columnaTenant(),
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
	...restriccionesTenant('ficha_fotos', table.tenantId, table.id, [[table.fichaId, fichasMonitoreo.id, fichasMonitoreo.tenantId], [table.proyectoId, proyectos.id, proyectos.tenantId]]),
	indiceTenant('ficha_fotos', table.tenantId),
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
	tenantId: columnaTenant(),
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
	...restriccionesTenant('ficha_firmas', table.tenantId, table.id, [[table.fichaId, fichasMonitoreo.id, fichasMonitoreo.tenantId]]),
	indiceTenant('ficha_firmas', table.tenantId),
	foreignKey({
		columns: [table.fichaId],
		foreignColumns: [fichasMonitoreo.id],
		name: "ficha_firmas_ficha_id_fkey"
	}).onDelete("cascade"),
	unique("ficha_firmas_ficha_id_rol_firmante_key").on(table.fichaId, table.rolFirmante),
	check("ficha_firmas_estado_firma_check", sql`(estado_firma)::text = ANY ((ARRAY['capturada'::character varying, 'pendiente'::character varying])::text[])`),
]);

export const informes = pgTable("informes", {
	tenantId: columnaTenant(),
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
	...restriccionesTenant('informes', table.tenantId, table.id, [[table.proyectoId, proyectos.id, proyectos.tenantId]]),
	indiceTenant('informes', table.tenantId),
	index("idx_informes_proyecto").using("btree", table.proyectoId.asc().nullsLast().op("uuid_ops"), table.tipoInforme.asc().nullsLast().op("enum_ops"), table.estado.asc().nullsLast().op("enum_ops")),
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
	plantillaSnapshot: jsonb('plantilla_snapshot').$type<PlantillaResuelta>(),
	tenantId: columnaTenant(),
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
	...restriccionesTenant('informe_versiones', table.tenantId, table.id, [[table.informeId, informes.id, informes.tenantId]]),
	indiceTenant('informe_versiones', table.tenantId),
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

// ── CADENAS DE CUSTODIA (Requerimiento #11) ───────────────────────────────────

const contenidoBinario = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });

export const cadenasCustodia = pgTable("cadenas_custodia", {
	plantillaSnapshot: jsonb('plantilla_snapshot').$type<PlantillaResuelta>(),
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	agenteId: uuid("agente_id").notNull(),
	sedeId: uuid("sede_id").notNull(),
	periodoInicio: date("periodo_inicio").notNull(),
	periodoFin: date("periodo_fin").notNull(),
	codigo: varchar({ length: 300 }).notNull(),
	totalFichas: integer("total_fichas").notNull().default(0),
	totalMuestras: integer("total_muestras").notNull().default(0),
	estado: varchar({ length: 20 }).notNull().default('emitida'),
	archivoPdfUrl: varchar("archivo_pdf_url", { length: 500 }),
	archivoPdfNombre: varchar("archivo_pdf_nombre", { length: 255 }),
	generadoEn: timestamp("generado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	generadoPor: uuid("generado_por"),
	firmadoEn: timestamp("firmado_en", { withTimezone: true, mode: 'string' }),
	firmadoPor: uuid("firmado_por"),
	hashDocumento: varchar("hash_documento", { length: 128 }),
	pdfFirmado: contenidoBinario('pdf_firmado'),
	hashTokenVerificacion: char('hash_token_verificacion', { length: 64 }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('cadenas_custodia', table.tenantId, table.id, [[table.proyectoId, proyectos.id, proyectos.tenantId], [table.agenteId, agentesMonitoreo.id, agentesMonitoreo.tenantId], [table.sedeId, sedesMineras.id, sedesMineras.tenantId]]),
	indiceTenant('cadenas_custodia', table.tenantId),
	unique("cadenas_custodia_codigo_key").on(table.codigo),
	uniqueIndex('uq_cadenas_custodia_token_verificacion').on(table.hashTokenVerificacion),
	foreignKey({
		columns: [table.proyectoId],
		foreignColumns: [proyectos.id],
		name: "cadenas_custodia_proyecto_id_fkey"
	}).onDelete("cascade"),
	foreignKey({
		columns: [table.agenteId],
		foreignColumns: [agentesMonitoreo.id],
		name: "cadenas_custodia_agente_id_fkey"
	}),
	foreignKey({
		columns: [table.sedeId],
		foreignColumns: [sedesMineras.id],
		name: "cadenas_custodia_sede_id_fkey"
	}),
	foreignKey({
		columns: [table.generadoPor],
		foreignColumns: [usuarios.id],
		name: "cadenas_custodia_generado_por_fkey"
	}).onDelete("set null"),
	foreignKey({
		columns: [table.firmadoPor],
		foreignColumns: [usuarios.id],
		name: "cadenas_custodia_firmado_por_fkey"
	}).onDelete("set null"),
	check("cadenas_custodia_estado_check", sql`(estado)::text = ANY ((ARRAY['borrador'::character varying, 'emitida'::character varying, 'firmada'::character varying, 'anulada'::character varying])::text[])`),
]);

export const cadenaCustodiaItems = pgTable("cadena_custodia_items", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	cadenaCustodiaId: uuid("cadena_custodia_id").notNull(),
	fichaId: uuid("ficha_id").notNull(),
	numeroMuestra: integer("numero_muestra").notNull(),
	fechaMuestra: date("fecha_muestra").notNull(),
	horaMuestra: time("hora_muestra"),
	dniTrabajador: varchar("dni_trabajador", { length: 15 }),
	nombreTrabajador: varchar("nombre_trabajador", { length: 200 }),
	puestoTrabajador: varchar("puesto_trabajador", { length: 150 }),
	areaTrabajador: varchar("area_trabajador", { length: 150 }),
	puntoMonitoreo: varchar("punto_monitoreo", { length: 200 }),
	valorMedido: numeric("valor_medido", { precision: 10, scale: 4 }),
	valorTwa: numeric("valor_twa", { precision: 10, scale: 4 }),
	unidad: varchar({ length: 30 }).notNull(),
	limitePermisible: numeric("limite_permisible", { precision: 10, scale: 4 }),
	superaLimite: boolean("supera_limite").notNull().default(false),
	numeroSerieEquipo: varchar("numero_serie_equipo", { length: 100 }),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('cadena_custodia_items', table.tenantId, table.id, [[table.cadenaCustodiaId, cadenasCustodia.id, cadenasCustodia.tenantId], [table.fichaId, fichasMonitoreo.id, fichasMonitoreo.tenantId]]),
	indiceTenant('cadena_custodia_items', table.tenantId),
	foreignKey({
		columns: [table.cadenaCustodiaId],
		foreignColumns: [cadenasCustodia.id],
		name: "cadena_custodia_items_cadena_custodia_id_fkey"
	}).onDelete("cascade"),
	foreignKey({
		columns: [table.fichaId],
		foreignColumns: [fichasMonitoreo.id],
		name: "cadena_custodia_items_ficha_id_fkey"
	}).onDelete("cascade"),
]);

/**
 * Catálogo de equipos fuente de vibración para autocompletar la ficha de campo
 * de Vibración Cuerpo Completo. Se carga desde el Excel de fichas técnicas del
 * cliente; por ahora solo se importan los equipos cuya OBRA = TARMA.
 * El campo `sede` (ej: "TARMA") se usa para filtrar por la sede minera del
 * proyecto que ve el operario.
 */
export const equiposFuenteVibracion = pgTable("equipos_fuente_vibracion", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	sede: varchar({ length: 100 }).notNull(),
	obra: varchar({ length: 100 }),
	equipo: varchar({ length: 200 }).notNull(),
	marca: varchar({ length: 200 }),
	modelo: varchar({ length: 200 }),
	codigo: varchar({ length: 100 }),
	codigoCliente: varchar("codigo_cliente", { length: 100 }),
	fechaFabricacion: varchar("fecha_fabricacion", { length: 50 }),
	fechaFuncionamiento: varchar("fecha_funcionamiento", { length: 50 }),
	frecuenciaMantenimiento: varchar("frecuencia_mantenimiento", { length: 50 }),
	fechaUltimoMantenimiento: varchar("fecha_ultimo_mantenimiento", { length: 50 }),
	tipoEquipo: varchar("tipo_equipo", { length: 100 }),
	empresaAlquiler: varchar("empresa_alquiler", { length: 200 }),
	activo: boolean().default(true).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('equipos_fuente_vibracion', table.tenantId, table.id, []),
	indiceTenant('equipos_fuente_vibracion', table.tenantId),
	index("idx_equipos_fuente_vibracion_sede").using("btree", table.sede.asc().nullsLast().op("text_ops")),
	index("idx_equipos_fuente_vibracion_codigo").using("btree", table.codigo.asc().nullsLast().op("text_ops")),
]);

// ── "Análisis de datos" (Cerro Verde): detectores de gases ────────────────────
// Ver drizzle/0074_gas_lecturas.sql.

export const gasImportaciones = pgTable("gas_importaciones", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	programaId: uuid("programa_id").notNull(),
	nombreArchivo: varchar("nombre_archivo", { length: 300 }).notNull(),
	/** 'blackline' (.xlsx) | 'crowcon' (.csv) | 'hanwei' (.xls). */
	origen: varchar({ length: 20 }).default('blackline').notNull(),
	/** Qué export era: 'device-log' | 'device-report' | 'largo' | 'pivot-promedio' | 'pivot-twa' | 'crowcon'. Ver drizzle/0083. */
	tipoExport: varchar("tipo_export", { length: 30 }),
	filasTotal: integer("filas_total").default(0).notNull(),
	filasImportadas: integer("filas_importadas").default(0).notNull(),
	filasDuplicadas: integer("filas_duplicadas").default(0).notNull(),
	filasOmitidas: integer("filas_omitidas").default(0).notNull(),
	desde: timestamp({ mode: 'string' }),
	hasta: timestamp({ mode: 'string' }),
	creadoPor: uuid("creado_por"),
	/** Jornada legal sobre la que se normaliza el TWA: 8 o 12 h según el grupo. */
	jornadaHoras: smallint("jornada_horas").default(8).notNull(),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('gas_importaciones', table.tenantId, table.id, [[table.programaId, programas.id, programas.tenantId]]),
	indiceTenant('gas_importaciones', table.tenantId),
	index("idx_gas_importaciones_programa").on(table.programaId, table.createdAt),
	foreignKey({ columns: [table.programaId], foreignColumns: [programas.id], name: "gas_importaciones_programa_id_fkey" }).onDelete("cascade"),
	foreignKey({ columns: [table.creadoPor], foreignColumns: [usuarios.id], name: "gas_importaciones_creado_por_fkey" }).onDelete("set null"),
]);

/** HU-05: sobrevive a la eliminación de la importación, sin caducidad automática. */
export const gasArchivosOriginales = pgTable("gas_archivos_originales", {
	tenantId: columnaTenant(), // 0126 (HT-14)
	id: uuid().primaryKey().notNull(),
	importacionId: uuid("importacion_id").unique(),
	programaId: uuid("programa_id").notNull(),
	nombreArchivo: text("nombre_archivo").notNull(),
	tipoMime: varchar("tipo_mime", { length: 100 }).notNull(),
	contenido: contenidoBinario("contenido").notNull(),
	sha256: char({ length: 64 }).notNull(),
	tamanoBytes: integer("tamano_bytes").notNull(),
	creadoPor: uuid("creado_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('gas_archivos_originales', table.tenantId, table.id, [[table.programaId, programas.id, programas.tenantId], [table.importacionId, gasImportaciones.id, gasImportaciones.tenantId]]),
	indiceTenant('gas_archivos_originales', table.tenantId),
	index("idx_gas_originales_programa").on(table.programaId, table.createdAt),
	foreignKey({ columns: [table.importacionId], foreignColumns: [gasImportaciones.id], name: "gas_archivos_originales_importacion_id_fkey" }).onDelete("set null"),
	foreignKey({ columns: [table.programaId], foreignColumns: [programas.id], name: "gas_archivos_originales_programa_id_fkey" }).onDelete("cascade"),
	foreignKey({ columns: [table.creadoPor], foreignColumns: [usuarios.id], name: "gas_archivos_originales_creado_por_fkey" }).onDelete("set null"),
	check("gas_original_tamano_check", sql`tamano_bytes > 0 AND tamano_bytes <= 26214400 AND octet_length(contenido) = tamano_bytes`),
	check("gas_original_sha256_check", sql`sha256 ~ '^[0-9a-f]{64}$'`),
]);

export const gasLecturas = pgTable("gas_lecturas", {
	tenantId: columnaTenant(),
	id: bigserial({ mode: 'number' }).primaryKey().notNull(),
	programaId: uuid("programa_id").notNull(),
	importacionId: uuid("importacion_id").notNull(),
	gas: varchar({ length: 20 }).notNull(),
	equipo: varchar({ length: 60 }).notNull(),
	origen: varchar({ length: 20 }).default('blackline').notNull(),
	usuario: varchar({ length: 200 }),
	organizacion: varchar({ length: 200 }),
	grupo: varchar({ length: 200 }),
	zona: varchar({ length: 200 }),
	/** Hora del reloj del detector (`zonaHoraria`), sin convertir a UTC. */
	fechaLocal: timestamp("fecha_local", { mode: 'string' }).notNull(),
	zonaHoraria: varchar("zona_horaria", { length: 60 }),
	modo: varchar({ length: 80 }),
	bomba: varchar({ length: 20 }),
	valor: numeric({ precision: 12, scale: 4 }).notNull(),
	unidad: varchar({ length: 20 }).notNull(),
	longitud: numeric({ precision: 10, scale: 5 }),
	latitud: numeric({ precision: 10, scale: 5 }),
	/** Event Type del export ancho: 'Location', 'High threshold detected', 'Gas bump'… El más informativo de `eventos`. */
	evento: varchar({ length: 60 }),
	/** Todos los Event Type que trajo la lectura en cualquiera de los archivos, sin repetir. */
	eventos: text().array().default(sql`'{}'::text[]`).notNull(),
	/** Fila de calibración (Gas bump): fuera de KPIs, TWA, STEL y alertas. */
	esPrueba: boolean("es_prueba").default(false).notNull(),
	/** STEL que calculó el propio detector para esa lectura. */
	stelEquipo: numeric("stel_equipo", { precision: 12, scale: 4 }),
	/** TWA acumulado por el propio detector hasta esa lectura. */
	twaEquipo: numeric("twa_equipo", { precision: 12, scale: 4 }),
	hash: char({ length: 40 }).notNull(),
}, (table) => [
	...restriccionesTenant('gas_lecturas', table.tenantId, table.id, [[table.programaId, programas.id, programas.tenantId], [table.importacionId, gasImportaciones.id, gasImportaciones.tenantId]]),
	// Con `id` detrás: la clave foránea de gas_lectura_fuentes comprueba (id, tenant_id).
	index("idx_gas_lecturas_tenant").on(table.tenantId, table.id),
	uniqueIndex("gas_lecturas_programa_hash_key").on(table.programaId, table.hash),
	index("idx_gas_lecturas_serie").on(table.programaId, table.equipo, table.gas, table.fechaLocal),
	index("idx_gas_lecturas_importacion").on(table.importacionId),
	foreignKey({ columns: [table.programaId], foreignColumns: [programas.id], name: "gas_lecturas_programa_id_fkey" }).onDelete("cascade"),
	foreignKey({ columns: [table.importacionId], foreignColumns: [gasImportaciones.id], name: "gas_lecturas_importacion_id_fkey" }).onDelete("cascade"),
]);

/**
 * De qué archivo salió cada lectura. Los exports de Blackline se solapan y la
 * misma lectura llega en varios, así que `gas_lecturas.importacion_id` solo
 * guarda el que llegó primero: la procedencia completa vive aquí. Permite
 * comparar orígenes y borrar un archivo sin llevarse lo que otro también trae.
 */
export const gasLecturaFuentes = pgTable("gas_lectura_fuentes", {
	tenantId: columnaTenant(),
	lecturaId: bigint("lectura_id", { mode: 'number' }).notNull(),
	importacionId: uuid("importacion_id").notNull(),
}, (table) => [
	...restriccionesTenant('gas_lectura_fuentes', table.tenantId, undefined, [[table.lecturaId, gasLecturas.id, gasLecturas.tenantId], [table.importacionId, gasImportaciones.id, gasImportaciones.tenantId]]),
	indiceTenant('gas_lectura_fuentes', table.tenantId),
	primaryKey({ columns: [table.lecturaId, table.importacionId], name: "gas_lectura_fuentes_pkey" }),
	index("idx_gas_lectura_fuentes_importacion").on(table.importacionId),
	foreignKey({ columns: [table.lecturaId], foreignColumns: [gasLecturas.id], name: "gas_lectura_fuentes_lectura_id_fkey" }).onDelete("cascade"),
	foreignKey({ columns: [table.importacionId], foreignColumns: [gasImportaciones.id], name: "gas_lectura_fuentes_importacion_id_fkey" }).onDelete("cascade"),
]);

/** Justificación escrita para una hora de una serie (equipo + gas): por qué se dio un pico / salida de límite. */
export const gasJustificaciones = pgTable("gas_justificaciones", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	programaId: uuid("programa_id").notNull(),
	equipo: varchar({ length: 60 }).notNull(),
	gas: varchar({ length: 20 }).notNull(),
	/** Inicio de la hora, wall-clock del detector. */
	hora: timestamp({ mode: 'string' }).notNull(),
	texto: text().notNull(),
	creadoPor: uuid("creado_por"),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('gas_justificaciones', table.tenantId, table.id, [[table.programaId, programas.id, programas.tenantId]]),
	indiceTenant('gas_justificaciones', table.tenantId),
	unique("gas_justificaciones_programa_id_equipo_gas_hora_key").on(table.programaId, table.equipo, table.gas, table.hora),
	foreignKey({ columns: [table.programaId], foreignColumns: [programas.id], name: "gas_justificaciones_programa_id_fkey" }).onDelete("cascade"),
	foreignKey({ columns: [table.creadoPor], foreignColumns: [usuarios.id], name: "gas_justificaciones_creado_por_fkey" }).onDelete("set null"),
]);

/**
 * Justificación escrita para una alarma concreta: el tramo continuo en que el
 * gas estuvo cruzando un nivel de SSOst0026 §6.1.5.A.
 *
 * Distinta de `gasJustificaciones`, que explica una hora entera. La hora es
 * una ventana de la pantalla; la alarma es un hecho del detector, y puede
 * durar mucho menos que la hora que la contiene —trece segundos el
 * 2026-08-24—. Es la que va al informe.
 *
 * La alarma se calcula sobre las lecturas, no se guarda: su identidad estable
 * es el instante de la primera lectura que cruzó, con el gas y el nivel.
 * Migración 0085.
 */
export const gasAlarmaJustificaciones = pgTable("gas_alarma_justificaciones", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	programaId: uuid("programa_id").notNull(),
	equipo: varchar({ length: 60 }).notNull(),
	gas: varchar({ length: 20 }).notNull(),
	/** `alta` = nivel de evacuación; `baja` = punto de ajuste. */
	nivel: varchar({ length: 10 }).notNull(),
	/** `bajo` = salida por deficiencia (el O₂); `sobre` = por acumulación. */
	sentido: varchar({ length: 10 }).notNull(),
	/** Primera lectura que cruzó, wall-clock del detector, con segundos. */
	inicio: timestamp({ mode: 'string' }).notNull(),
	texto: text().notNull(),
	creadoPor: uuid("creado_por"),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('gas_alarma_justificaciones', table.tenantId, table.id, [[table.programaId, programas.id, programas.tenantId]]),
	indiceTenant('gas_alarma_justificaciones', table.tenantId),
	index("idx_gas_alarma_justificaciones_equipo").on(table.programaId, table.equipo, table.inicio),
	unique("gas_alarma_justificaciones_unico").on(table.programaId, table.equipo, table.gas, table.nivel, table.sentido, table.inicio),
	foreignKey({ columns: [table.programaId], foreignColumns: [programas.id], name: "gas_alarma_justificaciones_programa_id_fkey" }).onDelete("cascade"),
	foreignKey({ columns: [table.creadoPor], foreignColumns: [usuarios.id], name: "gas_alarma_justificaciones_creado_por_fkey" }).onDelete("set null"),
]);

/**
 * Lo que SSOst0026 pide registrar del monitoreo y el export no puede traer,
 * porque no es dato del sensor sino de quien monitoreó: hora de inicio y fin
 * (§6.1.4.C.e), quién llevó el detector y quién acompañó (§6.1.4.D) y, si se
 * cruzó la alarma alta, la evacuación y a quién se comunicó. Una fila por
 * equipo y día.
 * Ver drizzle/0081_gas_registro_seguridad.sql y
 * drizzle/0084_gas_registro_seguridad_monitorista.sql.
 */
export const gasRegistroSeguridad = pgTable("gas_registro_seguridad", {
	tenantId: columnaTenant(),
	version: integer().default(1).notNull(),
	estado: varchar({ length: 10 }).$type<'borrador' | 'cerrada'>().default('borrador').notNull(),
	cerradoEn: timestamp("cerrado_en", { withTimezone: true, mode: 'string' }),
	id: uuid().defaultRandom().primaryKey().notNull(),
	programaId: uuid("programa_id").notNull(),
	equipo: varchar({ length: 60 }).notNull(),
	/** Día de la jornada, en el reloj del detector. */
	fecha: date().notNull(),
	horaInicio: time("hora_inicio"),
	horaFin: time("hora_fin"),
	/** Quién llevó puesto el detector: en Cerro Verde, el propio trabajador. */
	monitorista: varchar({ length: 200 }),
	/** Quién acompañó, si acompañó alguien. Opcional a propósito. */
	acompanante: varchar({ length: 200 }),
	/** Falso mientras nadie la declare, aunque haya habido cruce de alarma alta. */
	evacuacion: boolean().default(false).notNull(),
	evacuacionHora: time("evacuacion_hora"),
	comunicadoA: varchar("comunicado_a", { length: 200 }),
	comunicacionHora: time("comunicacion_hora"),
	observaciones: text(),
	creadoPor: uuid("creado_por"),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('gas_registro_seguridad', table.tenantId, table.id, [[table.programaId, programas.id, programas.tenantId]]),
	indiceTenant('gas_registro_seguridad', table.tenantId),
	unique("gas_registro_seguridad_programa_id_equipo_fecha_key").on(table.programaId, table.equipo, table.fecha),
	check("gas_jornada_cierre_check", sql`(${table.estado} = 'borrador' AND ${table.cerradoEn} IS NULL) OR (${table.estado} = 'cerrada' AND ${table.cerradoEn} IS NOT NULL AND nullif(btrim(${table.monitorista}), '') IS NOT NULL AND ${table.horaInicio} IS NOT NULL AND ${table.horaFin} IS NOT NULL AND ${table.horaInicio} <= ${table.horaFin} AND (NOT ${table.evacuacion} OR (nullif(btrim(${table.comunicadoA}), '') IS NOT NULL AND ${table.evacuacionHora} IS NOT NULL AND ${table.comunicacionHora} IS NOT NULL)))`),
	foreignKey({ columns: [table.programaId], foreignColumns: [programas.id], name: "gas_registro_seguridad_programa_id_fkey" }).onDelete("cascade"),
	foreignKey({ columns: [table.creadoPor], foreignColumns: [usuarios.id], name: "gas_registro_seguridad_creado_por_fkey" }).onDelete("set null"),
]);

export const gasUmbrales = pgTable("gas_umbrales", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	programaId: uuid("programa_id").notNull(),
	gas: varchar({ length: 20 }).notNull(),
	unidad: varchar({ length: 20 }).notNull(),
	/** Alarma baja / punto de ajuste por abajo (O₂: deficiencia). SSOst0026 §6.1.5.A. */
	limiteInferior: numeric("limite_inferior", { precision: 12, scale: 4 }),
	/** Alarma baja / punto de ajuste por arriba: donde hay que actuar. */
	limiteSuperior: numeric("limite_superior", { precision: 12, scale: 4 }),
	/** Alarma alta: nivel al que se evacúa a quien no lleva EPP para quedarse. */
	evacuacion: numeric({ precision: 12, scale: 4 }),
	/** Margen de alerta previo al punto de ajuste. No lo pide la norma. */
	holgura: numeric({ precision: 12, scale: 4 }),
	stel: numeric({ precision: 12, scale: 4 }),
	twa: numeric({ precision: 12, scale: 4 }),
	umbralCambio: numeric("umbral_cambio", { precision: 12, scale: 4 }).default('1').notNull(),
    /** HU-12: lecturas por debajo de -tolerancia_deriva cuentan como deriva de cero. 0 = cualquier negativa. */
    toleranciaDeriva: numeric('tolerancia_deriva', { precision: 12, scale: 4 })
      .default('0')
      .notNull(),
	/** De dónde salen estos valores: 'SSOst0026 6.1.5.A', 'Config. detectores C1'… */
	fuenteNorma: varchar("fuente_norma", { length: 120 }),
	/** Lo que trae el export de Blackline, para compararlo con los vigentes. Ojo: sus
	 *  "Low/High Limit" son límites de exposición mal etiquetados, no setpoints. */
	limiteInferiorEquipo: numeric("limite_inferior_equipo", { precision: 12, scale: 4 }),
	limiteSuperiorEquipo: numeric("limite_superior_equipo", { precision: 12, scale: 4 }),
	stelEquipo: numeric("stel_equipo", { precision: 12, scale: 4 }),
	twaEquipo: numeric("twa_equipo", { precision: 12, scale: 4 }),
	sobreLimiteEquipo: numeric("sobre_limite_equipo", { precision: 12, scale: 4 }),
	fuenteEquipo: varchar("fuente_equipo", { length: 300 }),
	equipoVistoEn: timestamp("equipo_visto_en", { withTimezone: true, mode: 'string' }),
	updatedAt: timestamp("updated_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('gas_umbrales', table.tenantId, table.id, [[table.programaId, programas.id, programas.tenantId]]),
	indiceTenant('gas_umbrales', table.tenantId),
	unique("gas_umbrales_programa_id_gas_key").on(table.programaId, table.gas),
	foreignKey({ columns: [table.programaId], foreignColumns: [programas.id], name: "gas_umbrales_programa_id_fkey" }).onDelete("cascade"),
]);

/**
 * Caché del análisis redactado por la IA para una serie (equipo + gas + rango).
 * Cada análisis es una llamada de pago a Anthropic; una serie ya importada no
 * cambia, así que se guarda y se reutiliza en lugar de pagar por cada clic.
 * `hechosHash` es la huella del paquete de hechos que vio el modelo: si se
 * reimporta el periodo y las cifras cambian, la huella deja de coincidir y el
 * texto guardado se descarta solo. Ver drizzle/0082_gas_analisis_ia.sql.
 */
export const gasAnalisisIa = pgTable("gas_analisis_ia", {
	tenantId: columnaTenant(),
	id: uuid().defaultRandom().primaryKey().notNull(),
	programaId: uuid("programa_id").notNull(),
	equipo: varchar({ length: 60 }).notNull(),
	gas: varchar({ length: 20 }).notNull(),
	/** Rango pedido, tal cual llegó: '' cuando no se acotó (toda la serie). */
	desde: varchar({ length: 19 }).default('').notNull(),
	hasta: varchar({ length: 19 }).default('').notNull(),
	/** Jornada legal sobre la que se normalizó el TWA (8 o 12 h). */
	jornadaHoras: smallint("jornada_horas").default(8).notNull(),
	/** SHA-256 del JSON de hechos enviado al modelo. */
	hechosHash: char("hechos_hash", { length: 64 }).notNull(),
	modelo: varchar({ length: 60 }).notNull(),
	/** El objeto `Analisis` completo tal como lo consume la pantalla. */
	analisis: jsonb().notNull(),
	creadoPor: uuid("creado_por"),
	createdAt: timestamp("created_at", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('gas_analisis_ia', table.tenantId, table.id, [[table.programaId, programas.id, programas.tenantId]]),
	indiceTenant('gas_analisis_ia', table.tenantId),
	unique("gas_analisis_ia_programa_id_equipo_gas_desde_hasta_jornada_key").on(table.programaId, table.equipo, table.gas, table.desde, table.hasta, table.jornadaHoras),
	foreignKey({ columns: [table.programaId], foreignColumns: [programas.id], name: "gas_analisis_ia_programa_id_fkey" }).onDelete("cascade"),
	foreignKey({ columns: [table.creadoPor], foreignColumns: [usuarios.id], name: "gas_analisis_ia_creado_por_fkey" }).onDelete("set null"),
]);

// HU-22: catálogo propio del módulo de gases, independiente del inventario general.
export const gasDetectores = pgTable('gas_detectores', {
	tenantId: columnaTenant(),
  id: uuid().defaultRandom().primaryKey().notNull(),
  programaId: uuid('programa_id').notNull().references(() => programas.id, { onDelete: 'cascade' }),
  serie: varchar({ length: 60 }).notNull(),
  marca: varchar({ length: 100 }), modelo: varchar({ length: 150 }),
  fechaCalibracion: date('fecha_calibracion'), fechaVencimiento: date('fecha_vencimiento'),
  ultimoBump: timestamp('ultimo_bump', { mode: 'string' }),
  ultimaCalibracionEvento: timestamp('ultima_calibracion_evento', { mode: 'string' }),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	...restriccionesTenant('gas_detectores', table.tenantId, table.id, [[table.programaId, programas.id, programas.tenantId]]),
	indiceTenant('gas_detectores', table.tenantId),uniqueIndex('gas_detectores_programa_serie_key').on(table.programaId, sql`lower(btrim(${table.serie}))`)]);
