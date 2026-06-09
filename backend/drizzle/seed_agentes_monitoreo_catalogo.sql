-- Catálogo agentes de higiene — referencia SQL (ejecutar vía npm run db:seed:agentes)
-- La lógica de fusión de duplicados (Gases y Vapores → Gases, etc.) está en
-- scripts/seed-agentes-monitoreo-catalogo.ts para evitar violaciones de unicidad.

INSERT INTO agentes_monitoreo (nombre, descripcion, meta_puntos_por_dia, tipo_referencia, activo)
VALUES
  ('Dosimetría', 'Exposición personal al ruido', 5.00, 'puesto', TRUE),
  ('Sonometría', 'Medición por fuente / máquina', 5.00, 'fuente', TRUE),
  ('Vibración Mano Brazo', 'Vibración segmento mano-brazo', 4.00, 'puesto', TRUE),
  ('Vibración Cuerpo Completo', 'Vibración cuerpo entero', 4.00, 'puesto', TRUE),
  ('Estrés Térmico por Frío', 'Estrés térmico por exposición al frío', 5.00, 'area', TRUE),
  ('Estrés Térmico por Calor', 'Estrés térmico por exposición al calor', 5.00, 'area', TRUE),
  ('Radiación UV', 'Radiación ultravioleta', 4.00, 'area', TRUE),
  ('Iluminación', 'Niveles de iluminación', 6.00, 'area', TRUE),
  ('Partículas Inhalables', 'Polvo inhalable', 5.00, 'puesto', TRUE),
  ('Partículas Respirables', 'Polvo respirable', 5.00, 'puesto', TRUE),
  ('Sílice', 'Sílice cristalina respirable', 5.00, 'puesto', TRUE),
  ('Gases', 'Gases químicos', 4.00, 'puesto', TRUE),
  ('COV', 'Compuestos orgánicos volátiles', 4.00, 'puesto', TRUE),
  ('Humos Metálicos', 'Humos metálicos', 4.00, 'puesto', TRUE),
  ('Biológicos', 'Agentes biológicos', 3.00, 'fuente', TRUE),
  ('F. Disergonómicos', 'Factores disergonómicos', 3.00, 'puesto', TRUE),
  ('F. Psicosociales', 'Factores psicosociales', 3.00, 'puesto', TRUE),
  ('Ergonomía', 'Evaluación ergonómica', 3.00, 'puesto', TRUE),
  ('Compuestos Mecánicos Volátiles', 'Compuestos mecánicos volátiles', 4.00, 'puesto', TRUE)
ON CONFLICT (nombre) DO UPDATE SET
  descripcion = EXCLUDED.descripcion,
  meta_puntos_por_dia = EXCLUDED.meta_puntos_por_dia,
  tipo_referencia = EXCLUDED.tipo_referencia,
  activo = TRUE;
