ALTER TYPE "public"."tipo_alerta_vencimiento" ADD VALUE 'por_vencer';--> statement-breakpoint
CREATE TABLE "proyecto_sustentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"doc_url" varchar(500) NOT NULL,
	"doc_nombre" varchar(255) NOT NULL,
	"registrado_por" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "alertas_vencimiento" DROP CONSTRAINT "alertas_vencimiento_tipo_entidad_check";--> statement-breakpoint
ALTER TABLE "certificados_calibracion" DROP CONSTRAINT "certificados_calibracion_check";--> statement-breakpoint
ALTER TABLE "equipos_historial_estado" DROP CONSTRAINT "equipos_historial_estado_equipo_id_fkey";
--> statement-breakpoint
ALTER TABLE "equipos_historial_estado" DROP CONSTRAINT "equipos_historial_estado_registrado_por_fkey";
--> statement-breakpoint
ALTER TABLE "equipos" ALTER COLUMN "ubicacion" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "equipos" ALTER COLUMN "ubicacion" SET DEFAULT 'OFICINA'::text;--> statement-breakpoint
DROP TYPE "public"."ubicacion_equipo";--> statement-breakpoint
CREATE TYPE "public"."ubicacion_equipo" AS ENUM('OFICINA', 'LABORATORIO', 'ALMACEN', 'PLANTA', 'CAMPO', 'CLIENTE', 'REMOTO');--> statement-breakpoint
ALTER TABLE "equipos" ALTER COLUMN "ubicacion" SET DEFAULT 'OFICINA'::"public"."ubicacion_equipo";--> statement-breakpoint
ALTER TABLE "equipos" ALTER COLUMN "ubicacion" SET DATA TYPE "public"."ubicacion_equipo" USING "ubicacion"::"public"."ubicacion_equipo";--> statement-breakpoint
DROP INDEX "idx_proy_eq_devolucion";--> statement-breakpoint
DROP INDEX "idx_alertas_no_leidas";--> statement-breakpoint
DROP INDEX "idx_calibracion_equipo";--> statement-breakpoint
DROP INDEX "idx_calibracion_vencimiento";--> statement-breakpoint
DROP INDEX "idx_equipos_estado";--> statement-breakpoint
DROP INDEX "idx_equipos_proyecto";--> statement-breakpoint
DROP INDEX "idx_proy_equipos_activo";--> statement-breakpoint
ALTER TABLE "emos" ALTER COLUMN "fecha_emision" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "emos" ALTER COLUMN "fecha_vencimiento" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "emos" ALTER COLUMN "estado_aptitud" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "equipos_historial_estado" ALTER COLUMN "motivo" SET DATA TYPE varchar(500);--> statement-breakpoint
ALTER TABLE "tipos_equipo" ALTER COLUMN "descripcion" SET DATA TYPE varchar(300);--> statement-breakpoint
ALTER TABLE "ausencias" ADD COLUMN "ref_externa_rrhh" varchar(100);--> statement-breakpoint
ALTER TABLE "jornadas_campo" ADD COLUMN "notas" text;--> statement-breakpoint
ALTER TABLE "proyectos" ADD COLUMN "puntos_totales_monitoreo" smallint;--> statement-breakpoint
ALTER TABLE "proyectos" ADD COLUMN "encargado_personal_id" uuid;--> statement-breakpoint
ALTER TABLE "equipos_historial_estado" ADD COLUMN "campo_modificado" varchar(100);--> statement-breakpoint
ALTER TABLE "equipos_historial_estado" ADD COLUMN "valor_anterior" varchar(255);--> statement-breakpoint
ALTER TABLE "equipos_historial_estado" ADD COLUMN "valor_nuevo" varchar(255);--> statement-breakpoint
ALTER TABLE "tipos_equipo" ADD COLUMN "activo" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "proyecto_sustentos" ADD CONSTRAINT "proyecto_sustentos_proyecto_id_fkey" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proyecto_sustentos" ADD CONSTRAINT "proyecto_sustentos_registrado_por_fkey" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_proyecto_sustentos_proyecto" ON "proyecto_sustentos" USING btree ("proyecto_id" uuid_ops,"created_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "proyectos" ADD CONSTRAINT "proyectos_encargado_personal_id_fkey" FOREIGN KEY ("encargado_personal_id") REFERENCES "public"."personal"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipos_historial_estado" ADD CONSTRAINT "equipos_historial_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipos_historial_estado" ADD CONSTRAINT "equipos_historial_registrado_por_fkey" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_alertas_entidad" ON "alertas_vencimiento" USING btree ("entidad_id","tipo_entidad");--> statement-breakpoint
CREATE INDEX "idx_historial_equipo" ON "equipos_historial_estado" USING btree ("equipo_id");--> statement-breakpoint
CREATE INDEX "idx_alertas_no_leidas" ON "alertas_vencimiento" USING btree ("tipo_entidad","leida") WHERE leida = FALSE;--> statement-breakpoint
CREATE INDEX "idx_calibracion_equipo" ON "certificados_calibracion" USING btree ("equipo_id","vigente");--> statement-breakpoint
CREATE INDEX "idx_calibracion_vencimiento" ON "certificados_calibracion" USING btree ("fecha_vencimiento") WHERE vigente = TRUE;--> statement-breakpoint
CREATE INDEX "idx_equipos_estado" ON "equipos" USING btree ("estado_operatividad","estado_calibracion") WHERE activo = TRUE;--> statement-breakpoint
CREATE INDEX "idx_equipos_proyecto" ON "equipos" USING btree ("proyecto_asignado_id") WHERE proyecto_asignado_id IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_proy_equipos_activo" ON "proyecto_equipos" USING btree ("proyecto_id","equipo_id") WHERE fecha_devolucion IS NULL;--> statement-breakpoint
ALTER TABLE "equipos_historial_estado" DROP COLUMN "operatividad_anterior";--> statement-breakpoint
ALTER TABLE "equipos_historial_estado" DROP COLUMN "operatividad_nueva";--> statement-breakpoint
ALTER TABLE "equipos_historial_estado" DROP COLUMN "ubicacion_anterior";--> statement-breakpoint
ALTER TABLE "equipos_historial_estado" DROP COLUMN "ubicacion_nueva";