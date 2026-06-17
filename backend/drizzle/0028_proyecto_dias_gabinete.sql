-- HU-18: Días de gabinete por proyecto (post-campo: análisis + informes)
ALTER TABLE proyectos
  ADD COLUMN IF NOT EXISTS dias_gabinete smallint DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'proyectos_dias_gabinete_check'
  ) THEN
    ALTER TABLE proyectos
      ADD CONSTRAINT proyectos_dias_gabinete_check
      CHECK (dias_gabinete IS NULL OR dias_gabinete >= 0);
  END IF;
END$$;
