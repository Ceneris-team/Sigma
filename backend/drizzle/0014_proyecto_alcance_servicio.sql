-- Alcance del servicio por proyecto (módulo Comercial)
CREATE TABLE IF NOT EXISTS "proyecto_alcance_servicio" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "proyecto_id" uuid NOT NULL,
  "tipo_monitoreo" varchar(150) NOT NULL,
  "cantidad_puntos" smallint NOT NULL,
  "entregables_esperados" text NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "proyecto_alcance_servicio_proyecto_id_key" UNIQUE("proyecto_id"),
  CONSTRAINT "proyecto_alcance_servicio_cantidad_puntos_check" CHECK (cantidad_puntos > 0)
);

CREATE TABLE IF NOT EXISTS "proyecto_alcance_agentes" (
  "proyecto_id" uuid NOT NULL,
  "agente_id" uuid NOT NULL,
  CONSTRAINT "proyecto_alcance_agentes_pkey" PRIMARY KEY("proyecto_id","agente_id")
);

DO $$ BEGIN
IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'proyecto_alcance_servicio'::regclass AND conname = 'proyecto_alcance_servicio_proyecto_id_fkey') THEN
ALTER TABLE "proyecto_alcance_servicio"
  ADD CONSTRAINT "proyecto_alcance_servicio_proyecto_id_fkey"
  FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;
END IF;

IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'proyecto_alcance_agentes'::regclass AND conname = 'proyecto_alcance_agentes_proyecto_id_fkey') THEN
ALTER TABLE "proyecto_alcance_agentes"
  ADD CONSTRAINT "proyecto_alcance_agentes_proyecto_id_fkey"
  FOREIGN KEY ("proyecto_id") REFERENCES "public"."proyectos"("id") ON DELETE cascade ON UPDATE no action;
END IF;

IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'proyecto_alcance_agentes'::regclass AND conname = 'proyecto_alcance_agentes_agente_id_fkey') THEN
ALTER TABLE "proyecto_alcance_agentes"
  ADD CONSTRAINT "proyecto_alcance_agentes_agente_id_fkey"
  FOREIGN KEY ("agente_id") REFERENCES "public"."agentes_monitoreo"("id") ON DELETE cascade ON UPDATE no action;
END IF;
END $$;
