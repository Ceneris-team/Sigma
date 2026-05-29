ALTER TABLE "proyectos" ADD COLUMN IF NOT EXISTS "encargado_personal_id" uuid;
--> statement-breakpoint
ALTER TABLE "proyectos" ADD CONSTRAINT "proyectos_encargado_personal_id_fkey" FOREIGN KEY ("encargado_personal_id") REFERENCES "public"."personal"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
UPDATE "proyectos" p
SET "encargado_personal_id" = pp.personal_id
FROM "proyecto_personal" pp
WHERE pp.proyecto_id = p.id
  AND pp.fecha_desasignacion IS NULL
  AND pp.rol_en_proyecto = 'Jefe de proyecto'
  AND p.encargado_personal_id IS NULL;
