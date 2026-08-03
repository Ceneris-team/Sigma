-- Repara bases donde 0033_hu49_reprogramaciones.sql quedó marcada como aplicada
-- (por el bootstrap de run-migrations.ts) sin que la columna llegara a crearse:
-- "Crear proyecto" en Cerro Verde fallaba con
-- "no existe la columna «snapshot_original» en la relación «proyectos_historial»".
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'proyectos_historial' AND column_name = 'snapshot_original'
  ) THEN
    ALTER TABLE proyectos_historial
      ADD COLUMN snapshot_original jsonb;
  END IF;
END$$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'idx_proyectos_historial_proyecto_fecha'
  ) THEN
    CREATE INDEX idx_proyectos_historial_proyecto_fecha
      ON proyectos_historial (proyecto_id, created_at DESC);
  END IF;
END$$;
