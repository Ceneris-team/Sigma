-- Headcount planificado por proyecto (macro Excel / sede)
ALTER TABLE proyectos
  ADD COLUMN IF NOT EXISTS headcount integer;

ALTER TABLE proyectos
  DROP CONSTRAINT IF EXISTS proyectos_headcount_check;

ALTER TABLE proyectos
  ADD CONSTRAINT proyectos_headcount_check CHECK (headcount IS NULL OR headcount >= 0);

-- Inicializar desde sede asociada
UPDATE proyectos p
SET headcount = s.headcount
FROM sedes_mineras s
WHERE p.sede_minera_id = s.id
  AND p.headcount IS NULL;
