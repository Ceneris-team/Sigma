-- Marca de qué programa proviene un trabajador registrado desde el flujo
-- simplificado de un programa (hoy: Cerro Verde).
--
-- Sin esta columna no había forma de saber que un `personal` sin proyecto
-- asignado fue creado desde Cerro Verde, así que el listado lo descartaba
-- para no filtrar personal de otros programas. Resultado: el personal creado
-- sin proyecto desaparecía, y el bucket "Personal sin proyecto" del panel de
-- asignación quedaba siempre vacío.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'personal' AND column_name = 'programa_origen_id'
  ) THEN
    ALTER TABLE personal
      ADD COLUMN programa_origen_id uuid;

    ALTER TABLE personal
      ADD CONSTRAINT personal_programa_origen_id_fkey
      FOREIGN KEY (programa_origen_id) REFERENCES programas(id) ON DELETE SET NULL;
  END IF;
END$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'idx_personal_programa_origen'
  ) THEN
    CREATE INDEX idx_personal_programa_origen
      ON personal (programa_origen_id) WHERE programa_origen_id IS NOT NULL;
  END IF;
END$$;

-- Backfill: quien ya tiene una asignación vigente a un proyecto de un
-- programa queda marcado con ese programa como origen.
UPDATE personal p
SET programa_origen_id = pr.programa_id
FROM proyecto_personal pp
JOIN proyectos pr ON pr.id = pp.proyecto_id
WHERE pp.personal_id = p.id
  AND pp.fecha_desasignacion IS NULL
  AND pr.programa_id IS NOT NULL
  AND p.programa_origen_id IS NULL;
