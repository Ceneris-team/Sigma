-- HU-49: Gestión de reprogramaciones y estados
-- 1) Ampliar enum tipo_cambio_proyecto con 'cambio_estado' y 'reactivacion'
-- 2) Añadir columna snapshot_original jsonb en proyectos_historial (foto del cronograma)
-- 3) Índice para listar historial por proyecto ordenado por fecha

ALTER TYPE tipo_cambio_proyecto ADD VALUE IF NOT EXISTS 'cambio_estado';
ALTER TYPE tipo_cambio_proyecto ADD VALUE IF NOT EXISTS 'reactivacion';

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

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'idx_proyectos_historial_proyecto_fecha'
  ) THEN
    CREATE INDEX idx_proyectos_historial_proyecto_fecha
      ON proyectos_historial (proyecto_id, created_at DESC);
  END IF;
END$$;
