-- Agentes explícitos para alcance comercial (ruido, iluminación)
INSERT INTO agentes_monitoreo (nombre, meta_puntos_por_dia, activo)
VALUES
  ('Ruido', '5', TRUE),
  ('Iluminación', '6', TRUE)
ON CONFLICT (nombre) DO UPDATE SET activo = TRUE;
