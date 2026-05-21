-- HU-48: presupuesto total de puntos de monitoreo por proyecto
ALTER TABLE "proyectos"
  ADD COLUMN IF NOT EXISTS "puntos_totales_monitoreo" smallint;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'proyectos_puntos_totales_monitoreo_check'
  ) THEN
    ALTER TABLE "proyectos"
      ADD CONSTRAINT "proyectos_puntos_totales_monitoreo_check"
      CHECK (puntos_totales_monitoreo IS NULL OR puntos_totales_monitoreo >= 0);
  END IF;
END $$;
