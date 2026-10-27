-- Datos SOLO para la base local sigma_qa_local (SIG-825 · HT-91). Idempotente.
-- Lecturas de H2S de 4 ppm cada 5 min (límite TWA base de MINSUR: 10 ppm):
--   · QA-EQ-005: tres días seguidos, como el ejemplo de docs/ht-91-jornadas-por-dia.md:
--     24/10 06:00–14:00 (8 h), 25/10 06:00–18:00 (12 h) y 26/10 06:00–16:00 (10 h).
--   · QA-EQ-006: un solo día de 20 h (27/10 02:00–22:00), para ver que la jornada no se topa en 16 h.
--   · QA-EQ-007: un turno de noche que cruza medianoche (28/10 22:00 → 29/10 06:00, 8 h).
WITH prog AS (SELECT id FROM programas WHERE codigo = 'MINSUR'),
imp AS (
  INSERT INTO gas_importaciones (programa_id, nombre_archivo, origen, tipo_export, filas_total, filas_importadas, desde, hasta)
  SELECT id, 'QA_SIG-825_jornadas.xlsx', 'blackline', 'largo', 0, 0, '2026-10-24 06:00', '2026-10-29 06:00' FROM prog
  WHERE NOT EXISTS (SELECT 1 FROM gas_importaciones WHERE nombre_archivo = 'QA_SIG-825_jornadas.xlsx')
  RETURNING id, programa_id
),
tramos(equipo, desde, hasta) AS (VALUES
  ('QA-EQ-005', timestamp '2026-10-24 06:00', timestamp '2026-10-24 14:00'),
  ('QA-EQ-005', timestamp '2026-10-25 06:00', timestamp '2026-10-25 18:00'),
  ('QA-EQ-005', timestamp '2026-10-26 06:00', timestamp '2026-10-26 16:00'),
  ('QA-EQ-006', timestamp '2026-10-27 02:00', timestamp '2026-10-27 22:00'),
  ('QA-EQ-007', timestamp '2026-10-28 22:00', timestamp '2026-10-29 06:00')
),
filas AS (
  SELECT t.equipo, ts FROM tramos t, generate_series(t.desde, t.hasta, interval '5 minutes') AS ts
)
INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, origen, usuario, fecha_local, valor, unidad, evento, eventos, es_prueba, hash)
SELECT imp.programa_id, imp.id, 'H2S', f.equipo, 'blackline', 'QA SIG-825', f.ts, 4, 'ppm', NULL, '{}'::text[], FALSE,
       md5('sig825-' || f.equipo || f.ts::text)
FROM imp, filas f;
