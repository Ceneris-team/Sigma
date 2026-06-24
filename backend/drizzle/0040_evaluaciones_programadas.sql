CREATE TABLE IF NOT EXISTS "evaluaciones_programadas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"agente_id" uuid NOT NULL,
	"cantidad_programada" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "evaluaciones_programadas_proyecto_agente_key" UNIQUE("proyecto_id","agente_id"),
	CONSTRAINT "evaluaciones_programadas_cantidad_check" CHECK ("cantidad_programada" >= 0)
);
--> statement-breakpoint
ALTER TABLE "evaluaciones_programadas" ADD CONSTRAINT "evaluaciones_programadas_proyecto_id_fkey" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "evaluaciones_programadas" ADD CONSTRAINT "evaluaciones_programadas_agente_id_fkey" FOREIGN KEY ("agente_id") REFERENCES "public"."agentes_monitoreo"("id") ON DELETE cascade ON UPDATE no action;
