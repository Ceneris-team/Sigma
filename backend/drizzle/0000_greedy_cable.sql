-- Current sql file was generated after introspecting the database
-- If you want to run this migration please uncomment this code before executing migrations
/*
CREATE TYPE "public"."disponibilidad_personal" AS ENUM('disponible', 'asignado', 'descanso', 'ausente', 'inactivo');--> statement-breakpoint
CREATE TYPE "public"."estado_aptitud" AS ENUM('apto', 'apto_con_restricciones', 'no_apto');--> statement-breakpoint
CREATE TYPE "public"."estado_ausencia" AS ENUM('pendiente', 'aprobada', 'rechazada');--> statement-breakpoint
CREATE TYPE "public"."estado_calibracion" AS ENUM('vigente', 'por_vencer', 'vencida', 'sin_certificado');--> statement-breakpoint
CREATE TYPE "public"."estado_emo" AS ENUM('vigente', 'por_vencer', 'vencido');--> statement-breakpoint
CREATE TYPE "public"."estado_ficha" AS ENUM('borrador', 'completa', 'sincronizada', 'con_incidencia');--> statement-breakpoint
CREATE TYPE "public"."estado_informe" AS ENUM('borrador', 'en_revision', 'aprobado');--> statement-breakpoint
CREATE TYPE "public"."estado_operatividad" AS ENUM('operativo', 'inoperativo', 'en_mantenimiento', 'pendiente_revision');--> statement-breakpoint
CREATE TYPE "public"."estado_proyecto" AS ENUM('en_planificacion', 'activo', 'reprogramado', 'completado', 'cerrado');--> statement-breakpoint
CREATE TYPE "public"."estado_sync" AS ENUM('pendiente', 'procesado', 'error', 'descartado');--> statement-breakpoint
CREATE TYPE "public"."fuente_emo" AS ENUM('manual', 'sistema_externo');--> statement-breakpoint
CREATE TYPE "public"."rol_firmante" AS ENUM('trabajador_evaluado', 'soma', 'monitorista');--> statement-breakpoint
CREATE TYPE "public"."tipo_ausencia" AS ENUM('permiso', 'enfermedad', 'vacaciones', 'emergencia');--> statement-breakpoint
CREATE TYPE "public"."tipo_bloque_cronograma" AS ENUM('traslado', 'induccion', 'campo', 'gabinete');--> statement-breakpoint
CREATE TYPE "public"."tipo_cambio_proyecto" AS ENUM('edicion_basica', 'reprogramacion');--> statement-breakpoint
CREATE TYPE "public"."tipo_dia_cronograma" AS ENUM('campo', 'traslado', 'induccion', 'gabinete', 'descanso');--> statement-breakpoint
CREATE TYPE "public"."tipo_informe" AS ENUM('tecnico_campo', 'reporte_mensual');--> statement-breakpoint
CREATE TYPE "public"."ubicacion_equipo" AS ENUM('en_oficina', 'asignado_proyecto', 'en_mantenimiento', 'extraviado');--> statement-breakpoint
CREATE TABLE "roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" varchar(50) NOT NULL,
	"etiqueta" varchar(100) NOT NULL,
	"descripcion" text,
	"activo" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "roles_nombre_key" UNIQUE("nombre")
);
--> statement-breakpoint
CREATE TABLE "roles_permisos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rol_id" uuid NOT NULL,
	"permiso_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "roles_permisos_rol_id_permiso_id_key" UNIQUE("permiso_id","rol_id")
);
--> statement-breakpoint
CREATE TABLE "permisos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"modulo" varchar(80) NOT NULL,
	"accion" varchar(80) NOT NULL,
	"descripcion" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "permisos_modulo_accion_key" UNIQUE("accion","modulo")
);
--> statement-breakpoint
CREATE TABLE "sesiones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"token_hash" varchar(255) NOT NULL,
	"ip_origen" varchar(45),
	"user_agent" text,
	"activa" boolean DEFAULT true NOT NULL,
	"expira_en" timestamp with time zone NOT NULL,
	"creada_en" timestamp with time zone DEFAULT now() NOT NULL,
	"cerrada_en" timestamp with time zone,
	CONSTRAINT "sesiones_token_hash_key" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "auditoria_acciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid,
	"accion" varchar(100) NOT NULL,
	"tabla_afectada" varchar(100),
	"registro_id" uuid,
	"datos_antes" jsonb,
	"datos_despues" jsonb,
	"ip_origen" varchar(45),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usuarios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rol_id" uuid NOT NULL,
	"nombres" varchar(100) NOT NULL,
	"apellidos" varchar(100) NOT NULL,
	"email" varchar(150) NOT NULL,
	"password_hash" varchar(255) NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"ultimo_acceso" timestamp with time zone,
	"intentos_fallidos" smallint DEFAULT 0 NOT NULL,
	"bloqueado_hasta" timestamp with time zone,
	"token_reset" varchar(255),
	"token_reset_expira" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"personal_id" uuid,
	CONSTRAINT "usuarios_email_key" UNIQUE("email"),
	CONSTRAINT "usuarios_personal_id_key" UNIQUE("personal_id")
);
--> statement-breakpoint
CREATE TABLE "personal" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dni" varchar(15) NOT NULL,
	"nombres" varchar(100) NOT NULL,
	"apellidos" varchar(100) NOT NULL,
	"cargo" varchar(100),
	"disponibilidad" "disponibilidad_personal" DEFAULT 'disponible' NOT NULL,
	"dias_descanso_acumulados" numeric(5, 1) DEFAULT '0' NOT NULL,
	"fecha_retorno_estimada" date,
	"activo" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personal_dni_key" UNIQUE("dni")
);
--> statement-breakpoint
CREATE TABLE "personal_historial_disponibilidad" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"personal_id" uuid NOT NULL,
	"disponibilidad_anterior" "disponibilidad_personal",
	"disponibilidad_nueva" "disponibilidad_personal" NOT NULL,
	"motivo" text,
	"registrado_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "emos_sync_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mecanismo" varchar(50),
	"iniciado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"finalizado_en" timestamp with time zone,
	"total_recibidos" integer DEFAULT 0 NOT NULL,
	"total_procesados" integer DEFAULT 0 NOT NULL,
	"total_errores" integer DEFAULT 0 NOT NULL,
	"total_descartados" integer DEFAULT 0 NOT NULL,
	"observaciones" text,
	"ejecutado_por" uuid
);
--> statement-breakpoint
CREATE TABLE "emos_staging" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ref_externa_id" varchar(100) NOT NULL,
	"dni_personal" varchar(15) NOT NULL,
	"fecha_emision" date,
	"fecha_vencimiento" date,
	"estado_aptitud_raw" varchar(50),
	"restricciones_raw" text,
	"datos_clinicos_json" jsonb,
	"estado_sync" "estado_sync" DEFAULT 'pendiente' NOT NULL,
	"error_mensaje" text,
	"procesado_en" timestamp with time zone,
	"sync_log_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "emos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"personal_id" uuid NOT NULL,
	"fecha_emision" date NOT NULL,
	"fecha_vencimiento" date NOT NULL,
	"estado_aptitud" "estado_aptitud" NOT NULL,
	"restricciones" text,
	"estado_emo" "estado_emo" DEFAULT 'vigente' NOT NULL,
	"vigente" boolean DEFAULT true NOT NULL,
	"fuente_origen" "fuente_emo" DEFAULT 'manual' NOT NULL,
	"ref_externa_id" varchar(100),
	"staging_id" uuid,
	"registrado_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ausencias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"personal_id" uuid NOT NULL,
	"tipo" "tipo_ausencia" NOT NULL,
	"fecha_inicio" date NOT NULL,
	"fecha_fin" date NOT NULL,
	"motivo" text,
	"estado" "estado_ausencia" DEFAULT 'pendiente' NOT NULL,
	"aprobado_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ausencias_check" CHECK (fecha_fin >= fecha_inicio)
);
--> statement-breakpoint
CREATE TABLE "clientes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"razon_social" varchar(300) NOT NULL,
	"ruc" varchar(20),
	"contacto" varchar(150),
	"email" varchar(150),
	"telefono" varchar(30),
	"activo" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clientes_ruc_key" UNIQUE("ruc")
);
--> statement-breakpoint
CREATE TABLE "proyectos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"codigo" varchar(50),
	"nombre" varchar(300) NOT NULL,
	"cliente_id" uuid NOT NULL,
	"sede_minera_id" uuid NOT NULL,
	"tipo_servicio" varchar(150),
	"fecha_inicio" date NOT NULL,
	"fecha_fin" date NOT NULL,
	"estado" "estado_proyecto" DEFAULT 'en_planificacion' NOT NULL,
	"sustento_doc_url" varchar(500),
	"sustento_doc_nombre" varchar(255),
	"alerta_facturacion" boolean DEFAULT false NOT NULL,
	"creado_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proyectos_codigo_key" UNIQUE("codigo"),
	CONSTRAINT "proyectos_check" CHECK (fecha_fin >= fecha_inicio)
);
--> statement-breakpoint
CREATE TABLE "sedes_mineras" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" varchar(200) NOT NULL,
	"ubicacion" varchar(300),
	"dias_traslado" smallint DEFAULT 0 NOT NULL,
	"dias_induccion" smallint DEFAULT 0 NOT NULL,
	"activa" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sedes_mineras_nombre_key" UNIQUE("nombre")
);
--> statement-breakpoint
CREATE TABLE "tipos_equipo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" varchar(100) NOT NULL,
	"descripcion" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tipos_equipo_nombre_key" UNIQUE("nombre")
);
--> statement-breakpoint
CREATE TABLE "equipos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tipo_equipo_id" uuid NOT NULL,
	"numero_serie" varchar(100) NOT NULL,
	"nombre_modelo" varchar(150),
	"marca" varchar(100),
	"estado_calibracion" "estado_calibracion" DEFAULT 'sin_certificado' NOT NULL,
	"fecha_proxima_calibracion" date,
	"estado_operatividad" "estado_operatividad" DEFAULT 'operativo' NOT NULL,
	"ubicacion" "ubicacion_equipo" DEFAULT 'en_oficina' NOT NULL,
	"proyecto_asignado_id" uuid,
	"fecha_retorno_estimada" date,
	"activo" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "equipos_numero_serie_key" UNIQUE("numero_serie")
);
--> statement-breakpoint
CREATE TABLE "certificados_calibracion" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"equipo_id" uuid NOT NULL,
	"numero_certificado" varchar(100) NOT NULL,
	"laboratorio" varchar(200) NOT NULL,
	"fecha_emision" date NOT NULL,
	"fecha_vencimiento" date NOT NULL,
	"archivo_pdf_url" varchar(500) NOT NULL,
	"archivo_pdf_nombre" varchar(255),
	"vigente" boolean DEFAULT true NOT NULL,
	"subido_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "certificados_calibracion_check" CHECK (fecha_vencimiento >= fecha_emision)
);
--> statement-breakpoint
CREATE TABLE "equipos_historial_estado" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"equipo_id" uuid NOT NULL,
	"operatividad_anterior" "estado_operatividad",
	"operatividad_nueva" "estado_operatividad" NOT NULL,
	"ubicacion_anterior" "ubicacion_equipo",
	"ubicacion_nueva" "ubicacion_equipo" NOT NULL,
	"motivo" text,
	"registrado_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "proyecto_personal" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"personal_id" uuid NOT NULL,
	"rol_en_proyecto" varchar(100),
	"fecha_asignacion" date NOT NULL,
	"fecha_desasignacion" date,
	"asignado_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "proyecto_equipos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"equipo_id" uuid NOT NULL,
	"fecha_asignacion" date NOT NULL,
	"fecha_devolucion" date,
	"asignado_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cronograma_bloques" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"tipo_bloque" "tipo_bloque_cronograma" NOT NULL,
	"fecha_inicio" date NOT NULL,
	"fecha_fin" date NOT NULL,
	"orden" smallint NOT NULL,
	"notas" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cronograma_bloques_check" CHECK (fecha_fin >= fecha_inicio)
);
--> statement-breakpoint
CREATE TABLE "cronograma_dias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"fecha" date NOT NULL,
	"tipo_dia" "tipo_dia_cronograma" NOT NULL,
	"notas" text,
	"registrado_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cronograma_dias_proyecto_id_fecha_tipo_dia_key" UNIQUE("fecha","proyecto_id","tipo_dia")
);
--> statement-breakpoint
CREATE TABLE "proyecto_metas_monitoreo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"agente_id" uuid NOT NULL,
	"puntos_requeridos" smallint NOT NULL,
	"meta_puntos_por_dia" numeric(5, 2),
	"dias_campo_estimados" numeric(6, 2),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "proyecto_metas_monitoreo_proyecto_id_agente_id_key" UNIQUE("agente_id","proyecto_id"),
	CONSTRAINT "proyecto_metas_monitoreo_puntos_requeridos_check" CHECK (puntos_requeridos >= 0)
);
--> statement-breakpoint
CREATE TABLE "agentes_monitoreo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" varchar(150) NOT NULL,
	"descripcion" text,
	"meta_puntos_por_dia" numeric(5, 2) DEFAULT '5' NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agentes_monitoreo_nombre_key" UNIQUE("nombre")
);
--> statement-breakpoint
CREATE TABLE "proyectos_historial" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"tipo_cambio" "tipo_cambio_proyecto" NOT NULL,
	"campo_modificado" varchar(100),
	"valor_anterior" text,
	"valor_nuevo" text,
	"motivo" text,
	"estado_anterior" varchar(50),
	"estado_nuevo" varchar(50),
	"fecha_inicio_anterior" date,
	"fecha_fin_anterior" date,
	"registrado_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fichas_monitoreo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"personal_id" uuid NOT NULL,
	"equipo_id" uuid NOT NULL,
	"agente_id" uuid NOT NULL,
	"fecha_campo" date NOT NULL,
	"hora_inicio" time NOT NULL,
	"hora_fin" time NOT NULL,
	"dni_evaluado" varchar(15) NOT NULL,
	"nombre_evaluado" varchar(200) NOT NULL,
	"puesto_evaluado" varchar(150),
	"area_evaluado" varchar(150),
	"valor_min" numeric(10, 4),
	"valor_max" numeric(10, 4),
	"valor_pico" numeric(10, 4),
	"valor_twa" numeric(10, 4),
	"unidad" varchar(30) NOT NULL,
	"limite_permisible" numeric(10, 4),
	"supera_limite" boolean DEFAULT false NOT NULL,
	"punto_monitoreo" varchar(200),
	"estado" "estado_ficha" DEFAULT 'borrador' NOT NULL,
	"pendiente_offline" boolean DEFAULT false NOT NULL,
	"notas_campo" text,
	"creado_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fichas_monitoreo_check" CHECK (hora_fin > hora_inicio)
);
--> statement-breakpoint
CREATE TABLE "ficha_archivos_equipo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ficha_id" uuid NOT NULL,
	"equipo_id" uuid NOT NULL,
	"archivo_url" varchar(500) NOT NULL,
	"archivo_nombre" varchar(255) NOT NULL,
	"formato" varchar(50),
	"extraccion_ok" boolean DEFAULT false NOT NULL,
	"valor_min_extraido" numeric(10, 4),
	"valor_max_extraido" numeric(10, 4),
	"valor_twa_extraido" numeric(10, 4),
	"grafica_url" varchar(500),
	"alerta_limite" boolean DEFAULT false NOT NULL,
	"error_extraccion" text,
	"subido_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ficha_fotos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ficha_id" uuid NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"fecha_campo" date NOT NULL,
	"foto_url" varchar(500) NOT NULL,
	"foto_nombre" varchar(255),
	"orden" smallint DEFAULT 1 NOT NULL,
	"incluir_informe" boolean DEFAULT true NOT NULL,
	"subido_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ficha_firmas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ficha_id" uuid NOT NULL,
	"rol_firmante" "rol_firmante" NOT NULL,
	"nombre_firmante" varchar(200),
	"dni_firmante" varchar(15),
	"firma_imagen_url" varchar(500),
	"estado_firma" varchar(20) DEFAULT 'capturada' NOT NULL,
	"firmado_en" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ficha_firmas_ficha_id_rol_firmante_key" UNIQUE("ficha_id","rol_firmante"),
	CONSTRAINT "ficha_firmas_estado_firma_check" CHECK ((estado_firma)::text = ANY ((ARRAY['capturada'::character varying, 'pendiente'::character varying])::text[]))
);
--> statement-breakpoint
CREATE TABLE "informes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"tipo_informe" "tipo_informe" NOT NULL,
	"titulo" varchar(300) NOT NULL,
	"periodo_inicio" date,
	"periodo_fin" date,
	"estado" "estado_informe" DEFAULT 'borrador' NOT NULL,
	"version_actual" smallint DEFAULT 1 NOT NULL,
	"aprobado_por" uuid,
	"aprobado_en" timestamp with time zone,
	"generado_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "informe_versiones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"informe_id" uuid NOT NULL,
	"numero_version" smallint NOT NULL,
	"archivo_url" varchar(500) NOT NULL,
	"archivo_nombre" varchar(255) NOT NULL,
	"formato" varchar(10) DEFAULT 'pdf' NOT NULL,
	"estado" varchar(20) DEFAULT 'borrador' NOT NULL,
	"notas_revision" text,
	"generado_por" uuid,
	"aprobado_por" uuid,
	"aprobado_en" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "informe_versiones_informe_id_numero_version_key" UNIQUE("informe_id","numero_version"),
	CONSTRAINT "informe_versiones_formato_check" CHECK ((formato)::text = ANY ((ARRAY['pdf'::character varying, 'docx'::character varying])::text[])),
	CONSTRAINT "informe_versiones_estado_check" CHECK ((estado)::text = ANY ((ARRAY['borrador'::character varying, 'aprobado'::character varying])::text[]))
);
--> statement-breakpoint
ALTER TABLE "roles_permisos" ADD CONSTRAINT "roles_permisos_rol_id_fkey" FOREIGN KEY ("rol_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roles_permisos" ADD CONSTRAINT "roles_permisos_permiso_id_fkey" FOREIGN KEY ("permiso_id") REFERENCES "public"."permisos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sesiones" ADD CONSTRAINT "sesiones_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auditoria_acciones" ADD CONSTRAINT "auditoria_acciones_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_rol_id_fkey" FOREIGN KEY ("rol_id") REFERENCES "public"."roles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_personal_id_fkey" FOREIGN KEY ("personal_id") REFERENCES "public"."personal"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_historial_disponibilidad" ADD CONSTRAINT "personal_historial_disponibilidad_personal_id_fkey" FOREIGN KEY ("personal_id") REFERENCES "public"."personal"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_historial_disponibilidad" ADD CONSTRAINT "personal_historial_disponibilidad_registrado_por_fkey" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emos_sync_log" ADD CONSTRAINT "emos_sync_log_ejecutado_por_fkey" FOREIGN KEY ("ejecutado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emos_staging" ADD CONSTRAINT "emos_staging_sync_log_id_fkey" FOREIGN KEY ("sync_log_id") REFERENCES "public"."emos_sync_log"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emos" ADD CONSTRAINT "emos_personal_id_fkey" FOREIGN KEY ("personal_id") REFERENCES "public"."personal"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emos" ADD CONSTRAINT "emos_staging_id_fkey" FOREIGN KEY ("staging_id") REFERENCES "public"."emos_staging"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "emos" ADD CONSTRAINT "emos_registrado_por_fkey" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ausencias" ADD CONSTRAINT "ausencias_personal_id_fkey" FOREIGN KEY ("personal_id") REFERENCES "public"."personal"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ausencias" ADD CONSTRAINT "ausencias_aprobado_por_fkey" FOREIGN KEY ("aprobado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proyectos" ADD CONSTRAINT "proyectos_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proyectos" ADD CONSTRAINT "proyectos_sede_minera_id_fkey" FOREIGN KEY ("sede_minera_id") REFERENCES "public"."sedes_mineras"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proyectos" ADD CONSTRAINT "proyectos_creado_por_fkey" FOREIGN KEY ("creado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipos" ADD CONSTRAINT "equipos_tipo_equipo_id_fkey" FOREIGN KEY ("tipo_equipo_id") REFERENCES "public"."tipos_equipo"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipos" ADD CONSTRAINT "equipos_proyecto_asignado_id_fkey" FOREIGN KEY ("proyecto_asignado_id") REFERENCES "public"."proyectos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "certificados_calibracion" ADD CONSTRAINT "certificados_calibracion_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "certificados_calibracion" ADD CONSTRAINT "certificados_calibracion_subido_por_fkey" FOREIGN KEY ("subido_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipos_historial_estado" ADD CONSTRAINT "equipos_historial_estado_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipos_historial_estado" ADD CONSTRAINT "equipos_historial_estado_registrado_por_fkey" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proyecto_personal" ADD CONSTRAINT "proyecto_personal_proyecto_id_fkey" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proyecto_personal" ADD CONSTRAINT "proyecto_personal_personal_id_fkey" FOREIGN KEY ("personal_id") REFERENCES "public"."personal"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proyecto_personal" ADD CONSTRAINT "proyecto_personal_asignado_por_fkey" FOREIGN KEY ("asignado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proyecto_equipos" ADD CONSTRAINT "proyecto_equipos_proyecto_id_fkey" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proyecto_equipos" ADD CONSTRAINT "proyecto_equipos_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proyecto_equipos" ADD CONSTRAINT "proyecto_equipos_asignado_por_fkey" FOREIGN KEY ("asignado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cronograma_bloques" ADD CONSTRAINT "cronograma_bloques_proyecto_id_fkey" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cronograma_dias" ADD CONSTRAINT "cronograma_dias_proyecto_id_fkey" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cronograma_dias" ADD CONSTRAINT "cronograma_dias_registrado_por_fkey" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proyecto_metas_monitoreo" ADD CONSTRAINT "proyecto_metas_monitoreo_proyecto_id_fkey" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proyecto_metas_monitoreo" ADD CONSTRAINT "proyecto_metas_monitoreo_agente_id_fkey" FOREIGN KEY ("agente_id") REFERENCES "public"."agentes_monitoreo"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proyectos_historial" ADD CONSTRAINT "proyectos_historial_proyecto_id_fkey" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proyectos_historial" ADD CONSTRAINT "proyectos_historial_registrado_por_fkey" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fichas_monitoreo" ADD CONSTRAINT "fichas_monitoreo_proyecto_id_fkey" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fichas_monitoreo" ADD CONSTRAINT "fichas_monitoreo_personal_id_fkey" FOREIGN KEY ("personal_id") REFERENCES "public"."personal"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fichas_monitoreo" ADD CONSTRAINT "fichas_monitoreo_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fichas_monitoreo" ADD CONSTRAINT "fichas_monitoreo_agente_id_fkey" FOREIGN KEY ("agente_id") REFERENCES "public"."agentes_monitoreo"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fichas_monitoreo" ADD CONSTRAINT "fichas_monitoreo_creado_por_fkey" FOREIGN KEY ("creado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ficha_archivos_equipo" ADD CONSTRAINT "ficha_archivos_equipo_ficha_id_fkey" FOREIGN KEY ("ficha_id") REFERENCES "public"."fichas_monitoreo"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ficha_archivos_equipo" ADD CONSTRAINT "ficha_archivos_equipo_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ficha_archivos_equipo" ADD CONSTRAINT "ficha_archivos_equipo_subido_por_fkey" FOREIGN KEY ("subido_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ficha_fotos" ADD CONSTRAINT "ficha_fotos_ficha_id_fkey" FOREIGN KEY ("ficha_id") REFERENCES "public"."fichas_monitoreo"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ficha_fotos" ADD CONSTRAINT "ficha_fotos_proyecto_id_fkey" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ficha_fotos" ADD CONSTRAINT "ficha_fotos_subido_por_fkey" FOREIGN KEY ("subido_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ficha_firmas" ADD CONSTRAINT "ficha_firmas_ficha_id_fkey" FOREIGN KEY ("ficha_id") REFERENCES "public"."fichas_monitoreo"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "informes" ADD CONSTRAINT "informes_proyecto_id_fkey" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "informes" ADD CONSTRAINT "informes_aprobado_por_fkey" FOREIGN KEY ("aprobado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "informes" ADD CONSTRAINT "informes_generado_por_fkey" FOREIGN KEY ("generado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "informe_versiones" ADD CONSTRAINT "informe_versiones_informe_id_fkey" FOREIGN KEY ("informe_id") REFERENCES "public"."informes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "informe_versiones" ADD CONSTRAINT "informe_versiones_generado_por_fkey" FOREIGN KEY ("generado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "informe_versiones" ADD CONSTRAINT "informe_versiones_aprobado_por_fkey" FOREIGN KEY ("aprobado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_sesiones_expira" ON "sesiones" USING btree ("expira_en" timestamptz_ops) WHERE (activa = true);--> statement-breakpoint
CREATE INDEX "idx_sesiones_usuario" ON "sesiones" USING btree ("usuario_id" bool_ops,"activa" bool_ops);--> statement-breakpoint
CREATE INDEX "idx_auditoria_tabla" ON "auditoria_acciones" USING btree ("tabla_afectada" text_ops,"registro_id" uuid_ops);--> statement-breakpoint
CREATE INDEX "idx_auditoria_usuario" ON "auditoria_acciones" USING btree ("usuario_id" uuid_ops,"created_at" timestamptz_ops);--> statement-breakpoint
CREATE INDEX "idx_usuarios_personal" ON "usuarios" USING btree ("personal_id" uuid_ops);--> statement-breakpoint
CREATE INDEX "idx_usuarios_rol" ON "usuarios" USING btree ("rol_id" uuid_ops);--> statement-breakpoint
CREATE INDEX "idx_personal_disponibilidad" ON "personal" USING btree ("disponibilidad" enum_ops) WHERE (activo = true);--> statement-breakpoint
CREATE INDEX "idx_emos_staging_estado" ON "emos_staging" USING btree ("estado_sync" enum_ops) WHERE (estado_sync = 'pendiente'::estado_sync);--> statement-breakpoint
CREATE INDEX "idx_emos_personal" ON "emos" USING btree ("personal_id" bool_ops,"vigente" bool_ops);--> statement-breakpoint
CREATE INDEX "idx_emos_vencimiento" ON "emos" USING btree ("fecha_vencimiento" date_ops) WHERE (estado_emo <> 'vencido'::estado_emo);--> statement-breakpoint
CREATE INDEX "idx_ausencias_personal" ON "ausencias" USING btree ("personal_id" date_ops,"fecha_inicio" date_ops,"fecha_fin" date_ops);--> statement-breakpoint
CREATE INDEX "idx_proyectos_estado" ON "proyectos" USING btree ("estado" enum_ops) WHERE (estado <> ALL (ARRAY['completado'::estado_proyecto, 'cerrado'::estado_proyecto]));--> statement-breakpoint
CREATE INDEX "idx_proyectos_fechas" ON "proyectos" USING btree ("fecha_inicio" date_ops,"fecha_fin" date_ops);--> statement-breakpoint
CREATE INDEX "idx_equipos_estado" ON "equipos" USING btree ("estado_operatividad" enum_ops,"estado_calibracion" enum_ops) WHERE (activo = true);--> statement-breakpoint
CREATE INDEX "idx_equipos_proyecto" ON "equipos" USING btree ("proyecto_asignado_id" uuid_ops) WHERE (proyecto_asignado_id IS NOT NULL);--> statement-breakpoint
CREATE INDEX "idx_calibracion_equipo" ON "certificados_calibracion" USING btree ("equipo_id" bool_ops,"vigente" bool_ops);--> statement-breakpoint
CREATE INDEX "idx_calibracion_vencimiento" ON "certificados_calibracion" USING btree ("fecha_vencimiento" date_ops) WHERE (vigente = true);--> statement-breakpoint
CREATE INDEX "idx_proy_personal_activo" ON "proyecto_personal" USING btree ("proyecto_id" uuid_ops,"personal_id" uuid_ops) WHERE (fecha_desasignacion IS NULL);--> statement-breakpoint
CREATE INDEX "idx_proy_equipos_activo" ON "proyecto_equipos" USING btree ("proyecto_id" uuid_ops,"equipo_id" uuid_ops) WHERE (fecha_devolucion IS NULL);--> statement-breakpoint
CREATE INDEX "idx_cronograma_dias_proy" ON "cronograma_dias" USING btree ("proyecto_id" date_ops,"tipo_dia" date_ops,"fecha" date_ops);--> statement-breakpoint
CREATE INDEX "idx_fichas_offline" ON "fichas_monitoreo" USING btree ("pendiente_offline" bool_ops) WHERE (pendiente_offline = true);--> statement-breakpoint
CREATE INDEX "idx_fichas_personal" ON "fichas_monitoreo" USING btree ("personal_id" date_ops,"fecha_campo" uuid_ops);--> statement-breakpoint
CREATE INDEX "idx_fichas_proyecto_fecha" ON "fichas_monitoreo" USING btree ("proyecto_id" date_ops,"fecha_campo" uuid_ops,"agente_id" date_ops);--> statement-breakpoint
CREATE INDEX "idx_informes_proyecto" ON "informes" USING btree ("proyecto_id" enum_ops,"tipo_informe" uuid_ops,"estado" enum_ops);
*/