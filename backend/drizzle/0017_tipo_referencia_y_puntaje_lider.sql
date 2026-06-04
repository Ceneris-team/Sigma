-- HU — tipo_referencia en agentes_monitoreo y puntaje_lider en proyectos
-- Requerimientos: #17 (modelado agentes), #15 (evaluación post-cierre)

-- #17: tipo_referencia indica cómo la ficha se vincula al campo
--   puesto     = se vincula a un trabajador del headcount (dosimetría, vibración, sílice, etc.)
--   area       = se vincula a un área/ubicación de la sede (iluminación)
--   fuente     = se vincula a una fuente/máquina/equipo (sonometría, agentes biológicos)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'tipo_referencia_agente') THEN
    CREATE TYPE tipo_referencia_agente AS ENUM ('puesto', 'area', 'fuente');
  END IF;
END$$;

ALTER TABLE agentes_monitoreo
  ADD COLUMN IF NOT EXISTS tipo_referencia tipo_referencia_agente NOT NULL DEFAULT 'puesto';

-- Clasificación por defecto de los agentes conocidos (idempotente)
UPDATE agentes_monitoreo SET tipo_referencia = 'puesto'  WHERE nombre IN (
  'Dosimetría', 'Partículas Respirables', 'Partículas Inhalables',
  'Sílice', 'Humos metálicos', 'Gases', 'COVs', 'Ergonomía',
  'Vibración mano-brazo', 'Vibración cuerpo completo'
);

UPDATE agentes_monitoreo SET tipo_referencia = 'area' WHERE nombre IN (
  'Iluminación', 'Condiciones termo-higrométricas', 'Ruido ambiental'
);

UPDATE agentes_monitoreo SET tipo_referencia = 'fuente' WHERE nombre IN (
  'Sonometría', 'Agentes biológicos'
);

-- #15: puntaje_lider (0 a 5) y responsable_cierre_id en proyectos
-- Se evalúa al cierre del proyecto (HU-12) para medir el liderazgo en campo
ALTER TABLE proyectos
  ADD COLUMN IF NOT EXISTS puntaje_lider           smallint,
  ADD COLUMN IF NOT EXISTS puntaje_lider_registrado_en timestamp with time zone,
  ADD COLUMN IF NOT EXISTS puntaje_lider_comentario  text,
  ADD COLUMN IF NOT EXISTS puntaje_lider_registrado_por uuid;

ALTER TABLE proyectos
  ADD CONSTRAINT proyectos_puntaje_lider_check
  CHECK (puntaje_lider IS NULL OR puntaje_lider BETWEEN 0 AND 5);

ALTER TABLE proyectos
  ADD CONSTRAINT proyectos_puntaje_lider_registrado_por_fkey
  FOREIGN KEY (puntaje_lider_registrado_por)
  REFERENCES usuarios(id)
  ON DELETE SET NULL;

-- #12: Forzar formato SM-XXXX (4 dígitos correlativo) en proyectos.codigo
-- (se implementa también en código; este constraint es defensivo)
-- Primero: reasignar códigos legacy (PROJ-YYYY-XXXX o NULL) a SM-XXXX correlativo
DO $$
DECLARE
  rec RECORD;
  nuevo_codigo text;
  contador int := 1;
BEGIN
  FOR rec IN
    SELECT id FROM proyectos
    WHERE codigo IS NULL OR codigo !~ '^SM-[0-9]{4}$'
    ORDER BY created_at NULLS LAST, id
  LOOP
    nuevo_codigo := 'SM-' || lpad(contador::text, 4, '0');
    WHILE EXISTS (SELECT 1 FROM proyectos WHERE codigo = nuevo_codigo AND id <> rec.id) LOOP
      contador := contador + 1;
      nuevo_codigo := 'SM-' || lpad(contador::text, 4, '0');
    END LOOP;
    UPDATE proyectos SET codigo = nuevo_codigo WHERE id = rec.id;
    contador := contador + 1;
  END LOOP;
END$$;

ALTER TABLE proyectos
  DROP CONSTRAINT IF EXISTS proyectos_codigo_sm_format_check;
ALTER TABLE proyectos
  ADD CONSTRAINT proyectos_codigo_sm_format_check
  CHECK (codigo IS NULL OR codigo ~ '^SM-[0-9]{4}$');
