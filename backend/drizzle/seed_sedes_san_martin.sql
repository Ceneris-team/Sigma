-- Catálogo de 8 sedes San Martín (headcount base; días se configuran por mes o manualmente)
INSERT INTO sedes_mineras (nombre, headcount, dias_traslado, dias_induccion, activa)
VALUES
  ('ATOCONGO',     168,  0, 0, TRUE),
  ('PUCARA',        27,  0, 0, TRUE),
  ('TARMA',        116,  0, 0, TRUE),
  ('TEMBLADERA',     3,  0, 0, TRUE),
  ('CRDC',          19,  0, 0, TRUE),
  ('SHOUGANG',    1744,  0, 0, TRUE),
  ('SEDE CENTRAL', 131,  0, 0, TRUE),
  ('LA TAPADA',    759,  0, 0, TRUE)
ON CONFLICT (nombre) DO UPDATE SET
  headcount = EXCLUDED.headcount,
  updated_at = now();
