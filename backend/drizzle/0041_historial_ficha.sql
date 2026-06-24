ALTER TYPE "public"."estado_ficha" ADD VALUE IF NOT EXISTS 'observado';
--> statement-breakpoint
ALTER TYPE "public"."estado_ficha" ADD VALUE IF NOT EXISTS 'anulado';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "historial_ficha" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ficha_id" uuid NOT NULL,
	"accion" varchar(20) NOT NULL,
	"usuario_id" uuid,
	"comentario" text,
	"fecha" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "historial_ficha_accion_check" CHECK ("accion" IN ('aprobada', 'observada', 'anulada'))
);
--> statement-breakpoint
ALTER TABLE "historial_ficha" ADD CONSTRAINT "historial_ficha_ficha_id_fkey" FOREIGN KEY ("ficha_id") REFERENCES "public"."fichas_monitoreo"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "historial_ficha" ADD CONSTRAINT "historial_ficha_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_historial_ficha_ficha" ON "historial_ficha" USING btree ("ficha_id");
