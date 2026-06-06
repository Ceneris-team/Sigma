-- Catálogo oficial #17 — idempotente (sin renombrar legados; evita duplicados)
-- Ejecutar: npm run db:seed:agentes

INSERT INTO agentes_monitoreo (nombre, descripcion, meta_puntos_por_dia, tipo_referencia, activo)
VALUES
  ('Dosimetría', 'Exposición personal al ruido', 5.00, 'puesto', TRUE),
  ('Partículas Respirables', 'Polvo respirable', 5.00, 'puesto', TRUE),
  ('Partículas Inhalables', 'Polvo inhalable', 5.00, 'puesto', TRUE),
  ('Sílice', 'Sílice cristalina respirable', 5.00, 'puesto', TRUE),
  ('Humos Metálicos', 'Humos metálicos en puesto', 4.00, 'puesto', TRUE),
  ('Gases y Vapores', 'Gases y vapores químicos', 4.00, 'puesto', TRUE),
  ('COVs', 'Compuestos orgánicos volátiles', 4.00, 'puesto', TRUE),
  ('Ergonomía', 'Evaluación ergonómica por puesto', 3.00, 'puesto', TRUE),
  ('Vibración Mano-Brazo', 'Vibración segmento mano-brazo', 4.00, 'puesto', TRUE),
  ('Vibración Cuerpo Completo', 'Vibración cuerpo entero', 4.00, 'puesto', TRUE),
  ('Polvo Inhalable Total', 'Polvo inhalable total', 5.00, 'puesto', TRUE),
  ('Gases VOC Blackline', 'VOC Blackline', 4.00, 'puesto', TRUE),
  ('Iluminación', 'Niveles de iluminación por área', 6.00, 'area', TRUE),
  ('Condiciones Termo-higrométricas', 'Temperatura y humedad por área', 5.00, 'area', TRUE),
  ('Ruido Ambiental', 'Ruido ambiental por área', 5.00, 'area', TRUE),
  ('Sonometría', 'Medición por fuente / máquina', 5.00, 'fuente', TRUE),
  ('Agentes Biológicos', 'Evaluación por fuente de exposición', 3.00, 'fuente', TRUE)
ON CONFLICT (nombre) DO UPDATE SET
  descripcion = EXCLUDED.descripcion,
  meta_puntos_por_dia = EXCLUDED.meta_puntos_por_dia,
  tipo_referencia = EXCLUDED.tipo_referencia,
  activo = TRUE;

UPDATE agentes_monitoreo
SET activo = FALSE
WHERE nombre NOT IN (
  'Dosimetría', 'Partículas Respirables', 'Partículas Inhalables', 'Sílice',
  'Humos Metálicos', 'Gases y Vapores', 'COVs', 'Ergonomía',
  'Vibración Mano-Brazo', 'Vibración Cuerpo Completo', 'Polvo Inhalable Total',
  'Gases VOC Blackline', 'Iluminación', 'Condiciones Termo-higrométricas',
  'Ruido Ambiental', 'Sonometría', 'Agentes Biológicos'
);
