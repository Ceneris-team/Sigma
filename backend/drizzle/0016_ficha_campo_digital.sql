-- HU — Fichas de campo digital: campos por agente y sonometría sin trabajador obligatorio

ALTER TABLE fichas_monitoreo
  ADD COLUMN IF NOT EXISTS vinculacion_tipo varchar(20) NOT NULL DEFAULT 'trabajador',
  ADD COLUMN IF NOT EXISTS datos_agente jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE fichas_monitoreo
  ALTER COLUMN personal_id DROP NOT NULL,
  ALTER COLUMN dni_evaluado DROP NOT NULL,
  ALTER COLUMN nombre_evaluado DROP NOT NULL;

-- Agentes prioritarios y secundarios (idempotente por nombre único)
INSERT INTO agentes_monitoreo (nombre, descripcion, meta_puntos_por_dia, activo)
VALUES
  ('Partículas Respirables', 'Ficha de campo — partículas respirables', 5, TRUE),
  ('Partículas Inhalables', 'Ficha de campo — partículas inhalables', 5, TRUE),
  ('Vibración mano-brazo', 'Ficha de campo — vibración segmento mano-brazo', 4, TRUE),
  ('Vibración cuerpo completo', 'Ficha de campo — vibración cuerpo completo', 4, TRUE),
  ('Humos metálicos', 'Agente secundario — humos metálicos', 4, TRUE),
  ('Gases', 'Agente secundario — gases', 4, TRUE),
  ('COVs', 'Agente secundario — compuestos orgánicos volátiles', 4, TRUE),
  ('Ergonomía', 'Agente secundario — ergonomía', 3, TRUE)
ON CONFLICT (nombre) DO UPDATE SET
  activo = TRUE,
  descripcion = EXCLUDED.descripcion;
