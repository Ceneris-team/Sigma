CREATE TYPE "public"."estado_devolucion_equipo" AS ENUM('devuelto_operativo', 'devuelto_con_observaciones');--> statement-breakpoint
CREATE TYPE "public"."estado_habilitacion" AS ENUM('vigente', 'por_vencer', 'vencida', 'sin_documento');--> statement-breakpoint
CREATE TYPE "public"."fuente_ausencia" AS ENUM('manual', 'sync_rrhh');--> statement-breakpoint
CREATE TYPE "public"."tipo_alerta_vencimiento" AS ENUM('30_dias', '15_dias', 'vencida');--> statement-breakpoint
ALTER TYPE "public"."disponibilidad_personal" ADD VALUE 'gabinete' BEFORE 'descanso';--> statement-breakpoint
ALTER TYPE "public"."disponibilidad_personal" ADD VALUE 'vacaciones' BEFORE 'ausente';--> statement-breakpoint
ALTER TYPE "public"."estado_ausencia" ADD VALUE 'aprobado_lider' BEFORE 'aprobada';--> statement-breakpoint
ALTER TYPE "public"."estado_ausencia" ADD VALUE 'pendiente_rrhh' BEFORE 'aprobada';--> statement-breakpoint
CREATE TABLE "ajustes_descanso" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"personal_id" uuid NOT NULL,
	"dias_ajuste" numeric(5, 1) NOT NULL,
	"motivo" text NOT NULL,
	"registrado_por" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "jornadas_campo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"personal_id" uuid NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"fecha" date NOT NULL,
	"horas_jornada" smallint DEFAULT 12 NOT NULL,
	"genera_descanso" boolean DEFAULT true NOT NULL,
	"registrado_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "jornadas_campo_personal_id_fecha_key" UNIQUE("personal_id","fecha"),
	CONSTRAINT "jornadas_campo_horas_jornada_check" CHECK (horas_jornada IN (8, 10, 12))
);
--> statement-breakpoint
CREATE TABLE "personal_habilitaciones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"personal_id" uuid NOT NULL,
	"tipo_habilitacion_id" uuid NOT NULL,
	"fecha_emision" date NOT NULL,
	"fecha_vencimiento" date,
	"estado" "estado_habilitacion" DEFAULT 'sin_documento' NOT NULL,
	"archivo_pdf_url" varchar(500),
	"archivo_pdf_nombre" varchar(255),
	"vigente" boolean DEFAULT true NOT NULL,
	"registrado_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personal_habilitaciones_check" CHECK (fecha_vencimiento IS NULL OR fecha_vencimiento >= fecha_emision)
);
--> statement-breakpoint
CREATE TABLE "tipos_habilitacion" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sede_minera_id" uuid NOT NULL,
	"nombre" varchar(200) NOT NULL,
	"descripcion" text,
	"dias_validez" smallint,
	"obligatorio" boolean DEFAULT true NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tipos_habilitacion_sede_minera_id_nombre_key" UNIQUE("sede_minera_id","nombre")
);
--> statement-breakpoint
CREATE TABLE "alertas_vencimiento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tipo_entidad" varchar(30) NOT NULL,
	"entidad_id" uuid NOT NULL,
	"tipo_alerta" "tipo_alerta_vencimiento" NOT NULL,
	"enviada_en" timestamp with time zone DEFAULT now() NOT NULL,
	"email_destino" varchar(150) NOT NULL,
	"leida" boolean DEFAULT false NOT NULL,
	"leida_en" timestamp with time zone,
	CONSTRAINT "alertas_vencimiento_tipo_entidad_check" CHECK (tipo_entidad IN ('equipo_calibracion', 'personal_emo', 'personal_habilitacion'))
);
--> statement-breakpoint
ALTER TABLE "emos_staging" ALTER COLUMN "ref_externa_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "personal" ADD COLUMN "sede_id" uuid;--> statement-breakpoint
ALTER TABLE "personal" ADD COLUMN "saldo_vacaciones" numeric(5, 1) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "ausencias" ADD COLUMN "solicitado_por" uuid;--> statement-breakpoint
ALTER TABLE "ausencias" ADD COLUMN "validado_lider_por" uuid;--> statement-breakpoint
ALTER TABLE "ausencias" ADD COLUMN "validado_lider_en" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ausencias" ADD COLUMN "aprobado_rrhh_por" uuid;--> statement-breakpoint
ALTER TABLE "ausencias" ADD COLUMN "aprobado_rrhh_en" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ausencias" ADD COLUMN "motivo_rechazo" text;--> statement-breakpoint
ALTER TABLE "ausencias" ADD COLUMN "documento_respaldo_url" varchar(500);--> statement-breakpoint
ALTER TABLE "ausencias" ADD COLUMN "documento_respaldo_nombre" varchar(255);--> statement-breakpoint
ALTER TABLE "ausencias" ADD COLUMN "fuente" "fuente_ausencia" DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "proyecto_equipos" ADD COLUMN "estado_devolucion" "estado_devolucion_equipo";--> statement-breakpoint
ALTER TABLE "proyecto_equipos" ADD COLUMN "observacion_devolucion" varchar(500);--> statement-breakpoint
ALTER TABLE "proyecto_equipos" ADD COLUMN "registrado_devolucion_por" uuid;--> statement-breakpoint
ALTER TABLE "ajustes_descanso" ADD CONSTRAINT "ajustes_descanso_personal_id_fkey" FOREIGN KEY ("personal_id") REFERENCES "public"."personal"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ajustes_descanso" ADD CONSTRAINT "ajustes_descanso_registrado_por_fkey" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuarios"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jornadas_campo" ADD CONSTRAINT "jornadas_campo_personal_id_fkey" FOREIGN KEY ("personal_id") REFERENCES "public"."personal"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jornadas_campo" ADD CONSTRAINT "jornadas_campo_proyecto_id_fkey" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jornadas_campo" ADD CONSTRAINT "jornadas_campo_registrado_por_fkey" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_habilitaciones" ADD CONSTRAINT "personal_habilitaciones_personal_id_fkey" FOREIGN KEY ("personal_id") REFERENCES "public"."personal"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_habilitaciones" ADD CONSTRAINT "personal_habilitaciones_tipo_habilitacion_id_fkey" FOREIGN KEY ("tipo_habilitacion_id") REFERENCES "public"."tipos_habilitacion"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_habilitaciones" ADD CONSTRAINT "personal_habilitaciones_registrado_por_fkey" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tipos_habilitacion" ADD CONSTRAINT "tipos_habilitacion_sede_minera_id_fkey" FOREIGN KEY ("sede_minera_id") REFERENCES "public"."sedes_mineras"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_jornadas_proyecto" ON "jornadas_campo" USING btree ("proyecto_id" uuid_ops,"personal_id" uuid_ops,"fecha" date_ops);--> statement-breakpoint
CREATE INDEX "idx_jornadas_personal" ON "jornadas_campo" USING btree ("personal_id" uuid_ops,"fecha" date_ops) WHERE (genera_descanso = true);--> statement-breakpoint
CREATE INDEX "idx_hab_personal_vigente" ON "personal_habilitaciones" USING btree ("personal_id" uuid_ops,"vigente" bool_ops) WHERE (vigente = true);--> statement-breakpoint
CREATE INDEX "idx_hab_tipo" ON "personal_habilitaciones" USING btree ("tipo_habilitacion_id" uuid_ops,"estado" enum_ops);--> statement-breakpoint
CREATE INDEX "idx_tipos_hab_sede" ON "tipos_habilitacion" USING btree ("sede_minera_id" uuid_ops) WHERE (activo = true);--> statement-breakpoint
CREATE INDEX "idx_alertas_no_leidas" ON "alertas_vencimiento" USING btree ("tipo_entidad" text_ops,"leida" bool_ops) WHERE (leida = false);--> statement-breakpoint
ALTER TABLE "personal" ADD CONSTRAINT "personal_sede_id_fkey" FOREIGN KEY ("sede_id") REFERENCES "public"."sedes_mineras"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ausencias" ADD CONSTRAINT "ausencias_solicitado_por_fkey" FOREIGN KEY ("solicitado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ausencias" ADD CONSTRAINT "ausencias_validado_lider_por_fkey" FOREIGN KEY ("validado_lider_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ausencias" ADD CONSTRAINT "ausencias_aprobado_rrhh_por_fkey" FOREIGN KEY ("aprobado_rrhh_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proyecto_equipos" ADD CONSTRAINT "proyecto_equipos_registrado_devolucion_por_fkey" FOREIGN KEY ("registrado_devolucion_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_personal_sede" ON "personal" USING btree ("sede_id" uuid_ops);--> statement-breakpoint
CREATE INDEX "idx_ausencias_estado" ON "ausencias" USING btree ("estado" enum_ops,"personal_id" uuid_ops) WHERE (estado IN ('pendiente', 'aprobado_lider', 'pendiente_rrhh'));--> statement-breakpoint
CREATE INDEX "idx_proy_eq_devolucion" ON "proyecto_equipos" USING btree ("equipo_id" uuid_ops,"fecha_devolucion" date_ops) WHERE (fecha_devolucion IS NOT NULL);--> statement-breakpoint

-- HT-29: en las bases con datos, el diff 0006_overconfident_reaper del journal
-- (hoy en drizzle/historico/) cambió estas tablas después de 0003. Ninguna
-- migración manual lo repite, así que una base vacía quedaba con el historial
-- de equipos antiguo, distinto del que usa la app (src/db/schema/equipos.ts).
-- Este bloque solo corre en una base vacía, como el resto del esquema base.
ALTER TABLE "equipos_historial_estado"
  DROP COLUMN IF EXISTS "operatividad_anterior",
  DROP COLUMN IF EXISTS "operatividad_nueva",
  DROP COLUMN IF EXISTS "ubicacion_anterior",
  DROP COLUMN IF EXISTS "ubicacion_nueva",
  ADD COLUMN IF NOT EXISTS "campo_modificado" varchar(100),
  ADD COLUMN IF NOT EXISTS "valor_anterior" varchar(255),
  ADD COLUMN IF NOT EXISTS "valor_nuevo" varchar(255),
  ALTER COLUMN "motivo" SET DATA TYPE varchar(500);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_historial_equipo" ON "equipos_historial_estado" USING btree ("equipo_id");--> statement-breakpoint
ALTER TABLE "tipos_equipo"
  ALTER COLUMN "descripcion" SET DATA TYPE varchar(300),
  ADD COLUMN IF NOT EXISTS "activo" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "certificados_calibracion" DROP CONSTRAINT IF EXISTS "certificados_calibracion_check";--> statement-breakpoint
DROP INDEX IF EXISTS "idx_proy_eq_devolucion";
