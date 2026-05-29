CREATE TABLE IF NOT EXISTS "proyecto_sustentos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"proyecto_id" uuid NOT NULL,
	"doc_url" varchar(500) NOT NULL,
	"doc_nombre" varchar(255) NOT NULL,
	"registrado_por" uuid,
	"created_at" timestamptz DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "proyecto_sustentos" ADD CONSTRAINT "proyecto_sustentos_proyecto_id_fkey" FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "proyecto_sustentos" ADD CONSTRAINT "proyecto_sustentos_registrado_por_fkey" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_proyecto_sustentos_proyecto" ON "proyecto_sustentos" USING btree ("proyecto_id", "created_at" DESC);
--> statement-breakpoint
INSERT INTO "proyecto_sustentos" ("proyecto_id", "doc_url", "doc_nombre", "created_at")
SELECT p.id, p.sustento_doc_url, p.sustento_doc_nombre, COALESCE(p.updated_at, p.created_at)
FROM "proyectos" p
WHERE p.sustento_doc_url IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "proyecto_sustentos" ps WHERE ps.proyecto_id = p.id
  );
