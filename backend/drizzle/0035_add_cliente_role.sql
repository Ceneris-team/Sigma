CREATE TYPE "public"."estado_oportunidad_comercial" AS ENUM('en_cotizacion', 'aprobado', 'rechazado');--> statement-breakpoint
CREATE TYPE "public"."estado_horas_extra" AS ENUM('solicitada', 'aprobada_jefe', 'aprobada_gerencia', 'rechazada', 'ejecutada', 'cancelada');--> statement-breakpoint
CREATE TYPE "public"."tipo_referencia_agente" AS ENUM('puesto', 'area', 'fuente');--> statement-breakpoint
ALTER TYPE "public"."rol_firmante" ADD VALUE 'cliente';--> statement-breakpoint
ALTER TYPE "public"."tipo_cambio_proyecto" ADD VALUE 'cambio_estado';--> statement-breakpoint
ALTER TYPE "public"."tipo_cambio_proyecto" ADD VALUE 'reactivacion';--> statement-breakpoint
CREATE TABLE "push_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"token" varchar(500) NOT NULL,
	"plataforma" varchar(20) DEFAULT 'fcm' NOT NULL,
	"dispositivo" varchar(200),
	"activo" boolean DEFAULT true NOT NULL,
	"ultimo_envio_en" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "horas_extra_solicitudes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"personal_id" uuid NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"fecha_trabajo" date NOT NULL,
	"horas_solicitadas" numeric(4, 2) NOT NULL,
	"costo_estimado" numeric(10, 2),
	"justificacion" text NOT NULL,
	"estado" "estado_horas_extra" DEFAULT 'solicitada' NOT NULL,
	"solicitado_por" uuid NOT NULL,
	"solicitado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"aprobado_jefe_por" uuid,
	"aprobado_jefe_en" timestamp with time zone,
	"aprobado_jefe_comentario" text,
	"aprobado_gerencia_por" uuid,
	"aprobado_gerencia_en" timestamp with time zone,
	"aprobado_gerencia_comentario" text,
	"rechazado_por" uuid,
	"rechazado_en" timestamp with time zone,
	"rechazo_motivo" text,
	"notificado_comercial_en" timestamp with time zone,
	"ref_externa_rrhh" varchar(100),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "horas_extra_check" CHECK (horas_solicitadas > 0 AND horas_solicitadas <= 12)
);
--> statement-breakpoint
CREATE TABLE "regimenes_laborales" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"codigo" varchar(20) NOT NULL,
	"nombre" varchar(100) NOT NULL,
	"dias_trabajo" smallint NOT NULL,
	"dias_descanso" smallint NOT NULL,
	"descripcion" text,
	"activo" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "regimenes_laborales_codigo_key" UNIQUE("codigo")
);
--> statement-breakpoint
CREATE TABLE "sedes_config_mensual" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sede_minera_id" uuid NOT NULL,
	"anio_mes" char(7) NOT NULL,
	"headcount" integer DEFAULT 0 NOT NULL,
	"dias_traslado" smallint DEFAULT 0 NOT NULL,
	"dias_induccion" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sedes_config_mensual_sede_mes_key" UNIQUE("sede_minera_id","anio_mes"),
	CONSTRAINT "sedes_config_mensual_anio_mes_check" CHECK (anio_mes ~ '^[0-9]{4}-[0-9]{2}$'),
	CONSTRAINT "sedes_config_mensual_headcount_check" CHECK (headcount >= 0),
	CONSTRAINT "sedes_config_mensual_dias_traslado_check" CHECK (dias_traslado >= 0),
	CONSTRAINT "sedes_config_mensual_dias_induccion_check" CHECK (dias_induccion >= 0)
);
--> statement-breakpoint
CREATE TABLE "proyecto_headcount_importaciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"archivo_url" varchar(500) NOT NULL,
	"nombre_original" varchar(255) NOT NULL,
	"usuario_id" uuid,
	"total_filas" integer NOT NULL,
	"creados" integer NOT NULL,
	"actualizados" integer NOT NULL,
	"omitidos" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "proyecto_headcounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"dni" varchar(15),
	"cod_sap" varchar(50),
	"nombres_completos" varchar(200) NOT NULL,
	"nombres" varchar(100),
	"apellidos" varchar(100),
	"cargo" varchar(150),
	"area_nombre" varchar(150),
	"sub_area_nombre" varchar(150),
	"contrato" varchar(200),
	"frente" varchar(100),
	"guardia_sap" varchar(100),
	"turno" varchar(100),
	"grupo" varchar(100),
	"grupo_2" varchar(100),
	"fecha_ingreso" date,
	"procedencia" varchar(150),
	"distrito" varchar(150),
	"activo" boolean DEFAULT true NOT NULL,
	"importacion_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "oportunidades_comerciales" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"codigo_cotizacion" varchar(50),
	"nombre_cliente" varchar(300) NOT NULL,
	"cliente_id" uuid,
	"sede_minera_id" uuid,
	"tipo_servicio" varchar(150) NOT NULL,
	"alcance_preliminar" text,
	"puntos_estimados" smallint,
	"fecha_ejecucion_estimada" date NOT NULL,
	"estado" "estado_oportunidad_comercial" DEFAULT 'en_cotizacion' NOT NULL,
	"proyecto_id" uuid,
	"convertido_en" timestamp with time zone,
	"creado_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "idx_cotizacion_codigo" UNIQUE("codigo_cotizacion")
);
--> statement-breakpoint
CREATE TABLE "cadena_custodia_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cadena_custodia_id" uuid NOT NULL,
	"ficha_id" uuid NOT NULL,
	"numero_muestra" integer NOT NULL,
	"fecha_muestra" date NOT NULL,
	"hora_muestra" time,
	"dni_trabajador" varchar(15),
	"nombre_trabajador" varchar(200),
	"puesto_trabajador" varchar(150),
	"area_trabajador" varchar(150),
	"punto_monitoreo" varchar(200),
	"valor_medido" numeric(10, 4),
	"valor_twa" numeric(10, 4),
	"unidad" varchar(30) NOT NULL,
	"limite_permisible" numeric(10, 4),
	"supera_limite" boolean DEFAULT false NOT NULL,
	"numero_serie_equipo" varchar(100),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cadenas_custodia" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"agente_id" uuid NOT NULL,
	"sede_id" uuid NOT NULL,
	"periodo_inicio" date NOT NULL,
	"periodo_fin" date NOT NULL,
	"codigo" varchar(20) NOT NULL,
	"total_fichas" integer DEFAULT 0 NOT NULL,
	"total_muestras" integer DEFAULT 0 NOT NULL,
	"estado" varchar(20) DEFAULT 'emitida' NOT NULL,
	"archivo_pdf_url" varchar(500),
	"archivo_pdf_nombre" varchar(255),
	"generado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"generado_por" uuid,
	"firmado_en" timestamp with time zone,
	"firmado_por" uuid,
	"hash_documento" varchar(128),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cadenas_custodia_codigo_key" UNIQUE("codigo"),
	CONSTRAINT "cadenas_custodia_estado_check" CHECK ((estado)::text = ANY ((ARRAY['borrador'::character varying, 'emitida'::character varying, 'firmada'::character varying, 'anulada'::character varying])::text[]))
);
--> statement-breakpoint
ALTER TABLE "equipos" ALTER COLUMN "ubicacion" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "equipos" ALTER COLUMN "ubicacion" SET DEFAULT 'en_oficina'::text;--> statement-breakpoint
DROP TYPE "public"."ubicacion_equipo";--> statement-breakpoint
CREATE TYPE "public"."ubicacion_equipo" AS ENUM('en_oficina', 'asignado_proyecto', 'en_mantenimiento', 'extraviado');--> statement-breakpoint
ALTER TABLE "equipos" ALTER COLUMN "ubicacion" SET DEFAULT 'en_oficina'::"public"."ubicacion_equipo";--> statement-breakpoint
ALTER TABLE "equipos" ALTER COLUMN "ubicacion" SET DATA TYPE "public"."ubicacion_equipo" USING "ubicacion"::"public"."ubicacion_equipo";--> statement-breakpoint
ALTER TABLE "fichas_monitoreo" ALTER COLUMN "personal_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "fichas_monitoreo" ALTER COLUMN "dni_evaluado" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "fichas_monitoreo" ALTER COLUMN "nombre_evaluado" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "personal" ADD COLUMN "nombres_completos" varchar(200);--> statement-breakpoint
ALTER TABLE "personal" ADD COLUMN "cod_sap" varchar(50);--> statement-breakpoint
ALTER TABLE "personal" ADD COLUMN "fecha_ingreso" date;--> statement-breakpoint
ALTER TABLE "personal" ADD COLUMN "sub_area_nombre" varchar(150);--> statement-breakpoint
ALTER TABLE "personal" ADD COLUMN "guardia_sap" varchar(100);--> statement-breakpoint
ALTER TABLE "personal" ADD COLUMN "frente" varchar(100);--> statement-breakpoint
ALTER TABLE "personal" ADD COLUMN "proyecto_rrhh" varchar(300);--> statement-breakpoint
ALTER TABLE "personal" ADD COLUMN "turno" varchar(100);--> statement-breakpoint
ALTER TABLE "personal" ADD COLUMN "grupo" varchar(100);--> statement-breakpoint
ALTER TABLE "personal" ADD COLUMN "grupo_2" varchar(100);--> statement-breakpoint
ALTER TABLE "ausencias" ADD COLUMN "notificacion_push_en" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ausencias" ADD COLUMN "notificacion_push_error" text;--> statement-breakpoint
ALTER TABLE "agentes_monitoreo" ADD COLUMN "tipo_referencia" "tipo_referencia_agente" DEFAULT 'puesto' NOT NULL;--> statement-breakpoint
ALTER TABLE "cronograma_dias" ADD COLUMN "regimen_id" uuid;--> statement-breakpoint
ALTER TABLE "proyectos" ADD COLUMN "dias_traslado" smallint;--> statement-breakpoint
ALTER TABLE "proyectos" ADD COLUMN "dias_induccion" smallint;--> statement-breakpoint
ALTER TABLE "proyectos" ADD COLUMN "headcount" integer;--> statement-breakpoint
ALTER TABLE "proyectos" ADD COLUMN "puntaje_lider" smallint;--> statement-breakpoint
ALTER TABLE "proyectos" ADD COLUMN "puntaje_lider_registrado_en" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "proyectos" ADD COLUMN "puntaje_lider_comentario" text;--> statement-breakpoint
ALTER TABLE "proyectos" ADD COLUMN "puntaje_lider_registrado_por" uuid;--> statement-breakpoint
ALTER TABLE "proyectos_historial" ADD COLUMN "snapshot_original" jsonb;--> statement-breakpoint
ALTER TABLE "sedes_mineras" ADD COLUMN "headcount" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "fichas_monitoreo" ADD COLUMN "vinculacion_tipo" varchar(20) DEFAULT 'trabajador' NOT NULL;--> statement-breakpoint
ALTER TABLE "fichas_monitoreo" ADD COLUMN "datos_agente" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "fichas_monitoreo" ADD COLUMN "codigo_cadena" varchar(30);--> statement-breakpoint
ALTER TABLE "fichas_monitoreo" ADD COLUMN "cadena_custodia_id" uuid;--> statement-breakpoint
ALTER TABLE "push_tokens" ADD CONSTRAINT "push_tokens_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "horas_extra_solicitudes" ADD CONSTRAINT "horas_extra_solicitudes_personal_id_fkey" FOREIGN KEY ("personal_id") REFERENCES "public"."personal"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "horas_extra_solicitudes" ADD CONSTRAINT "horas_extra_solicitudes_proyecto_id_fkey" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "horas_extra_solicitudes" ADD CONSTRAINT "horas_extra_solicitudes_solicitado_por_fkey" FOREIGN KEY ("solicitado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "horas_extra_solicitudes" ADD CONSTRAINT "horas_extra_solicitudes_aprobado_jefe_por_fkey" FOREIGN KEY ("aprobado_jefe_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "horas_extra_solicitudes" ADD CONSTRAINT "horas_extra_solicitudes_aprobado_gerencia_por_fkey" FOREIGN KEY ("aprobado_gerencia_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "horas_extra_solicitudes" ADD CONSTRAINT "horas_extra_solicitudes_rechazado_por_fkey" FOREIGN KEY ("rechazado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sedes_config_mensual" ADD CONSTRAINT "sedes_config_mensual_sede_minera_id_fkey" FOREIGN KEY ("sede_minera_id") REFERENCES "public"."sedes_mineras"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proyecto_headcount_importaciones" ADD CONSTRAINT "proyecto_hc_importaciones_proyecto_id_fkey" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proyecto_headcount_importaciones" ADD CONSTRAINT "proyecto_hc_importaciones_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proyecto_headcounts" ADD CONSTRAINT "proyecto_headcounts_proyecto_id_fkey" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proyecto_headcounts" ADD CONSTRAINT "proyecto_headcounts_importacion_id_fkey" FOREIGN KEY ("importacion_id") REFERENCES "public"."proyecto_headcount_importaciones"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oportunidades_comerciales" ADD CONSTRAINT "oportunidades_comerciales_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "public"."clientes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oportunidades_comerciales" ADD CONSTRAINT "oportunidades_comerciales_sede_minera_id_fkey" FOREIGN KEY ("sede_minera_id") REFERENCES "public"."sedes_mineras"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oportunidades_comerciales" ADD CONSTRAINT "oportunidades_comerciales_proyecto_id_fkey" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oportunidades_comerciales" ADD CONSTRAINT "oportunidades_comerciales_creado_por_fkey" FOREIGN KEY ("creado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cadena_custodia_items" ADD CONSTRAINT "cadena_custodia_items_cadena_custodia_id_fkey" FOREIGN KEY ("cadena_custodia_id") REFERENCES "public"."cadenas_custodia"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cadena_custodia_items" ADD CONSTRAINT "cadena_custodia_items_ficha_id_fkey" FOREIGN KEY ("ficha_id") REFERENCES "public"."fichas_monitoreo"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cadenas_custodia" ADD CONSTRAINT "cadenas_custodia_proyecto_id_fkey" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cadenas_custodia" ADD CONSTRAINT "cadenas_custodia_agente_id_fkey" FOREIGN KEY ("agente_id") REFERENCES "public"."agentes_monitoreo"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cadenas_custodia" ADD CONSTRAINT "cadenas_custodia_sede_id_fkey" FOREIGN KEY ("sede_id") REFERENCES "public"."sedes_mineras"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cadenas_custodia" ADD CONSTRAINT "cadenas_custodia_generado_por_fkey" FOREIGN KEY ("generado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cadenas_custodia" ADD CONSTRAINT "cadenas_custodia_firmado_por_fkey" FOREIGN KEY ("firmado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_horas_extra_personal" ON "horas_extra_solicitudes" USING btree ("personal_id" uuid_ops,"fecha_trabajo" date_ops);--> statement-breakpoint
CREATE INDEX "idx_horas_extra_proyecto" ON "horas_extra_solicitudes" USING btree ("proyecto_id" enum_ops,"estado" uuid_ops,"fecha_trabajo" date_ops);--> statement-breakpoint
CREATE INDEX "idx_horas_extra_estado" ON "horas_extra_solicitudes" USING btree ("estado" date_ops,"solicitado_en" uuid_ops);--> statement-breakpoint
CREATE INDEX "idx_sedes_config_mensual_mes" ON "sedes_config_mensual" USING btree ("anio_mes" bpchar_ops);--> statement-breakpoint
CREATE INDEX "idx_proyecto_hc_importaciones_proyecto" ON "proyecto_headcount_importaciones" USING btree ("proyecto_id" uuid_ops,"created_at" timestamptz_ops);--> statement-breakpoint
CREATE INDEX "idx_proyecto_headcounts_proyecto" ON "proyecto_headcounts" USING btree ("proyecto_id" uuid_ops);--> statement-breakpoint
CREATE INDEX "idx_proyecto_headcounts_area" ON "proyecto_headcounts" USING btree ("proyecto_id" uuid_ops,"area_nombre" text_ops);--> statement-breakpoint
CREATE INDEX "idx_proyecto_headcounts_contrato" ON "proyecto_headcounts" USING btree ("proyecto_id" uuid_ops,"contrato" text_ops);--> statement-breakpoint
CREATE INDEX "idx_proyecto_headcounts_importacion" ON "proyecto_headcounts" USING btree ("importacion_id" uuid_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "uq_proyecto_headcounts_dni" ON "proyecto_headcounts" USING btree ("proyecto_id" uuid_ops,"dni" text_ops) WHERE (dni IS NOT NULL);--> statement-breakpoint
CREATE UNIQUE INDEX "uq_proyecto_headcounts_sap" ON "proyecto_headcounts" USING btree ("proyecto_id" uuid_ops,"cod_sap" text_ops) WHERE (dni IS NULL AND cod_sap IS NOT NULL);--> statement-breakpoint
CREATE INDEX "idx_oportunidades_estado" ON "oportunidades_comerciales" USING btree ("estado" enum_ops,"fecha_ejecucion_estimada" date_ops);--> statement-breakpoint
ALTER TABLE "proyectos" ADD CONSTRAINT "proyectos_puntaje_lider_registrado_por_fkey" FOREIGN KEY ("puntaje_lider_registrado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proyectos" ADD CONSTRAINT "proyectos_puntaje_lider_check" CHECK (puntaje_lider IS NULL OR puntaje_lider BETWEEN 0 AND 5);--> statement-breakpoint
ALTER TABLE "proyectos" ADD CONSTRAINT "proyectos_codigo_sm_format_check" CHECK (codigo IS NULL OR codigo ~ '^SM-[0-9]{4}$');--> statement-breakpoint
ALTER TABLE "proyectos" ADD CONSTRAINT "proyectos_headcount_check" CHECK (headcount IS NULL OR headcount >= 0);--> statement-breakpoint
ALTER TABLE "sedes_mineras" ADD CONSTRAINT "sedes_mineras_headcount_check" CHECK (headcount >= 0);