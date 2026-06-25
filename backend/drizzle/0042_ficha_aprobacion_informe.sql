ALTER TABLE "fichas_monitoreo" ADD COLUMN IF NOT EXISTS "aprobada_informe" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "fichas_monitoreo" ADD COLUMN IF NOT EXISTS "aprobada_informe_por" uuid;
--> statement-breakpoint
ALTER TABLE "fichas_monitoreo" ADD COLUMN IF NOT EXISTS "aprobada_informe_en" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "fichas_monitoreo" ADD CONSTRAINT "fichas_monitoreo_aprobada_informe_por_fkey" FOREIGN KEY ("aprobada_informe_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;
