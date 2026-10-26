-- Datos SOLO para la base local sigma_qa_local (SIG-821 · HU-20). Idempotente.
-- Serie de O2 del equipo QA-EQ-002 (21/10/2026, 06:00–08:00, una lectura cada 5 min) con:
--   · una alarma real del detector: 06:40 «Low threshold detected» (19.4 %vol) y 06:40:10 «Peak reading»
--     (19.3 %vol) del mismo episodio, que deben contarse como UNA alarma;
--   · una prueba de equipo a las 07:30 («Gas bump», es_prueba) que no es alarma.
-- El resto queda en 20.9 %vol: los promedios horarios no salen del límite.
WITH prog AS (SELECT id FROM programas WHERE codigo = 'MINSUR')
INSERT INTO gas_umbrales (programa_id, gas, unidad, limite_inferior, limite_superior, umbral_cambio, fuente_norma, updated_at)
SELECT id, 'O2', '%vol', 19.5, 23.5, 0.5, 'SSOst0026 6.1.5.A', now() FROM prog
WHERE NOT EXISTS (SELECT 1 FROM gas_umbrales u, prog WHERE u.programa_id = prog.id AND u.gas = 'O2');

WITH prog AS (SELECT id FROM programas WHERE codigo = 'MINSUR'),
imp AS (
  INSERT INTO gas_importaciones (programa_id, nombre_archivo, origen, tipo_export, filas_total, filas_importadas, desde, hasta)
  SELECT id, 'QA_SIG-821_alarma_detector.xlsx', 'blackline', 'largo', 27, 27, '2026-10-21 06:00', '2026-10-21 08:00' FROM prog
  WHERE NOT EXISTS (SELECT 1 FROM gas_importaciones WHERE nombre_archivo = 'QA_SIG-821_alarma_detector.xlsx')
  RETURNING id, programa_id
),
filas AS (
  SELECT timestamp '2026-10-21 06:00' + n * interval '5 minutes' AS ts, 20.9::numeric AS valor, NULL::text AS evento, FALSE AS prueba, 'n' || n AS k
  FROM generate_series(0, 24) AS n
  UNION ALL SELECT timestamp '2026-10-21 06:40:00', 19.4, 'Low threshold detected', FALSE, 'alarma'
  UNION ALL SELECT timestamp '2026-10-21 06:40:10', 19.3, 'Peak reading', FALSE, 'pico'
  UNION ALL SELECT timestamp '2026-10-21 07:30:05', 18.0, 'Gas bump', TRUE, 'bump'
)
INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, origen, usuario, fecha_local, valor, unidad, evento, es_prueba, hash)
SELECT imp.programa_id, imp.id, 'O2', 'QA-EQ-002', 'blackline', 'QA SIG-821', f.ts, f.valor, '%vol', f.evento, f.prueba, md5('sig821-' || f.k)
FROM imp, filas f;
