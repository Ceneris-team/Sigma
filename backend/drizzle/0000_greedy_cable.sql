-- Esquema base de SIGMA (introspección de drizzle-kit, mayo 2026).
--
-- HT-29: antes venía comentado y con clases de operador mal asignadas por la
-- introspección (bool_ops sobre uuid, date_ops sobre texto...) y columnas de algunos UNIQUE
-- en orden alfabético en vez del real. Ahora es
-- ejecutable: lo aplica `npm run db:migrate` SOLO en una base vacía, como
-- primer paso de la cadena. En una base existente se adopta sin ejecutarse
-- (ver MIGRACIONES_BASE en src/db/migraciones.ts).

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
	CONSTRAINT "roles_permisos_rol_id_permiso_id_key" UNIQUE("rol_id","permiso_id")
);
--> statement-breakpoint
CREATE TABLE "permisos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"modulo" varchar(80) NOT NULL,
	"accion" varchar(80) NOT NULL,
	"descripcion" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "permisos_modulo_accion_key" UNIQUE("modulo","accion")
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
	CONSTRAINT "cronograma_dias_proyecto_id_fecha_tipo_dia_key" UNIQUE("proyecto_id","fecha","tipo_dia")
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
	CONSTRAINT "proyecto_metas_monitoreo_proyecto_id_agente_id_key" UNIQUE("proyecto_id","agente_id"),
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
CREATE INDEX "idx_sesiones_expira" ON "sesiones" USING btree ("expira_en") WHERE (activa = true);--> statement-breakpoint
CREATE INDEX "idx_sesiones_usuario" ON "sesiones" USING btree ("usuario_id","activa");--> statement-breakpoint
CREATE INDEX "idx_auditoria_tabla" ON "auditoria_acciones" USING btree ("tabla_afectada","registro_id");--> statement-breakpoint
CREATE INDEX "idx_auditoria_usuario" ON "auditoria_acciones" USING btree ("usuario_id","created_at" DESC);--> statement-breakpoint
CREATE INDEX "idx_usuarios_personal" ON "usuarios" USING btree ("personal_id");--> statement-breakpoint
CREATE INDEX "idx_usuarios_rol" ON "usuarios" USING btree ("rol_id");--> statement-breakpoint
CREATE INDEX "idx_personal_disponibilidad" ON "personal" USING btree ("disponibilidad") WHERE (activo = true);--> statement-breakpoint
CREATE INDEX "idx_emos_staging_estado" ON "emos_staging" USING btree ("estado_sync") WHERE (estado_sync = 'pendiente'::estado_sync);--> statement-breakpoint
CREATE INDEX "idx_emos_personal" ON "emos" USING btree ("personal_id","vigente");--> statement-breakpoint
CREATE INDEX "idx_emos_vencimiento" ON "emos" USING btree ("fecha_vencimiento") WHERE (estado_emo <> 'vencido'::estado_emo);--> statement-breakpoint
CREATE INDEX "idx_ausencias_personal" ON "ausencias" USING btree ("personal_id","fecha_inicio","fecha_fin");--> statement-breakpoint
CREATE INDEX "idx_proyectos_estado" ON "proyectos" USING btree ("estado") WHERE (estado <> ALL (ARRAY['completado'::estado_proyecto, 'cerrado'::estado_proyecto]));--> statement-breakpoint
CREATE INDEX "idx_proyectos_fechas" ON "proyectos" USING btree ("fecha_inicio","fecha_fin");--> statement-breakpoint
CREATE INDEX "idx_equipos_estado" ON "equipos" USING btree ("estado_operatividad","estado_calibracion") WHERE (activo = true);--> statement-breakpoint
CREATE INDEX "idx_equipos_proyecto" ON "equipos" USING btree ("proyecto_asignado_id") WHERE (proyecto_asignado_id IS NOT NULL);--> statement-breakpoint
CREATE INDEX "idx_calibracion_equipo" ON "certificados_calibracion" USING btree ("equipo_id","vigente");--> statement-breakpoint
CREATE INDEX "idx_calibracion_vencimiento" ON "certificados_calibracion" USING btree ("fecha_vencimiento") WHERE (vigente = true);--> statement-breakpoint
CREATE INDEX "idx_proy_personal_activo" ON "proyecto_personal" USING btree ("proyecto_id","personal_id") WHERE (fecha_desasignacion IS NULL);--> statement-breakpoint
CREATE INDEX "idx_proy_equipos_activo" ON "proyecto_equipos" USING btree ("proyecto_id","equipo_id") WHERE (fecha_devolucion IS NULL);--> statement-breakpoint
CREATE INDEX "idx_cronograma_dias_proy" ON "cronograma_dias" USING btree ("proyecto_id","tipo_dia","fecha");--> statement-breakpoint
CREATE INDEX "idx_fichas_offline" ON "fichas_monitoreo" USING btree ("pendiente_offline") WHERE (pendiente_offline = true);--> statement-breakpoint
CREATE INDEX "idx_fichas_personal" ON "fichas_monitoreo" USING btree ("personal_id","fecha_campo");--> statement-breakpoint
CREATE INDEX "idx_fichas_proyecto_fecha" ON "fichas_monitoreo" USING btree ("proyecto_id","fecha_campo","agente_id");--> statement-breakpoint
CREATE INDEX "idx_informes_proyecto" ON "informes" USING btree ("proyecto_id","tipo_informe","estado");--> statement-breakpoint

-- HT-29: lo que la introspección no capturó del sigma_schema.sql original y la
-- cadena da por existente (0002 crea triggers con esta función). Igual que en
-- las bases con datos: updated_at automático en las 15 tablas del esquema base.
CREATE OR REPLACE FUNCTION public.fn_set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'ausencias', 'certificados_calibracion', 'clientes', 'cronograma_bloques',
        'cronograma_dias', 'equipos', 'fichas_monitoreo', 'informes', 'personal',
        'proyecto_equipos', 'proyecto_metas_monitoreo', 'proyecto_personal',
        'proyectos', 'sedes_mineras', 'usuarios'
    ] LOOP
        EXECUTE format(
            'CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at()',
            'trg_' || t || '_updated_at', t
        );
    END LOOP;
END;
$$;--> statement-breakpoint

-- HT-29: funciones y triggers del sigma_schema.sql original que tampoco
-- capturó la introspección y que tienen las bases con datos. fn_sync_ubicacion_equipo
-- nace como esqueleto: su cuerpo real lo ponen 0007 y 0009.
CREATE OR REPLACE FUNCTION public.fn_sync_ubicacion_equipo()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
    RETURN NEW;
END;
$function$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.fn_alerta_facturacion()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
    -- Alerta si fecha_fin supera el 7 de diciembre del mismo año
    NEW.alerta_facturacion = NEW.fecha_fin > (DATE_TRUNC('year', NEW.fecha_fin) + INTERVAL '11 months 6 days')::DATE;
    RETURN NEW;
END;
$function$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.fn_calcular_dias_campo()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
    meta NUMERIC(5,2);
BEGIN
    meta = COALESCE(NEW.meta_puntos_por_dia, (
        SELECT meta_puntos_por_dia FROM agentes_monitoreo WHERE id = NEW.agente_id
    ));
    IF meta > 0 THEN
        NEW.dias_campo_estimados = ROUND(NEW.puntos_requeridos::NUMERIC / meta, 2);
    END IF;
    RETURN NEW;
END;
$function$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.fn_sync_calibracion_equipo()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
    -- Desactivar certificados anteriores
    IF NEW.vigente = TRUE THEN
        UPDATE certificados_calibracion
        SET    vigente = FALSE, updated_at = NOW()
        WHERE  equipo_id = NEW.equipo_id
          AND  id <> NEW.id
          AND  vigente = TRUE;
    END IF;

    -- Actualizar estado en equipos
    UPDATE equipos
    SET
        estado_calibracion = CASE
            WHEN NEW.fecha_vencimiento < CURRENT_DATE              THEN 'vencida'::estado_calibracion
            WHEN NEW.fecha_vencimiento <= CURRENT_DATE + INTERVAL '30 days' THEN 'por_vencer'::estado_calibracion
            ELSE 'vigente'::estado_calibracion
        END,
        fecha_proxima_calibracion = NEW.fecha_vencimiento,
        updated_at = NOW()
    WHERE id = NEW.equipo_id;

    RETURN NEW;
END;
$function$;--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.fn_sync_disponibilidad_personal()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
    IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND NEW.fecha_desasignacion IS NULL) THEN
        UPDATE personal
        SET    disponibilidad = 'asignado', updated_at = NOW()
        WHERE  id = NEW.personal_id;
    ELSIF TG_OP = 'UPDATE' AND NEW.fecha_desasignacion IS NOT NULL THEN
        UPDATE personal
        SET    disponibilidad = 'disponible', updated_at = NOW()
        WHERE  id = NEW.personal_id
          AND  NOT EXISTS (
              SELECT 1 FROM proyecto_personal
              WHERE  personal_id = NEW.personal_id
                AND  id <> NEW.id
                AND  fecha_desasignacion IS NULL
          );
    END IF;
    RETURN NEW;
END;
$function$;--> statement-breakpoint
CREATE TRIGGER trg_alerta_facturacion BEFORE INSERT OR UPDATE OF fecha_fin ON public.proyectos FOR EACH ROW EXECUTE FUNCTION fn_alerta_facturacion();--> statement-breakpoint
CREATE TRIGGER trg_calcular_dias_campo BEFORE INSERT OR UPDATE OF puntos_requeridos, meta_puntos_por_dia ON public.proyecto_metas_monitoreo FOR EACH ROW EXECUTE FUNCTION fn_calcular_dias_campo();--> statement-breakpoint
CREATE TRIGGER trg_sync_calibracion_equipo AFTER INSERT OR UPDATE ON public.certificados_calibracion FOR EACH ROW WHEN ((new.vigente = true)) EXECUTE FUNCTION fn_sync_calibracion_equipo();--> statement-breakpoint
CREATE TRIGGER trg_sync_disponibilidad_personal AFTER INSERT OR UPDATE OF fecha_desasignacion ON public.proyecto_personal FOR EACH ROW EXECUTE FUNCTION fn_sync_disponibilidad_personal();--> statement-breakpoint
CREATE TRIGGER trg_sync_ubicacion_equipo AFTER INSERT OR UPDATE OF fecha_devolucion ON public.proyecto_equipos FOR EACH ROW EXECUTE FUNCTION fn_sync_ubicacion_equipo();
