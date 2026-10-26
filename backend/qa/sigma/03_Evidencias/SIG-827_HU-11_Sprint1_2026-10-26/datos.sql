-- Datos SOLO para la base local sigma_qa_local (SIG-827 · HU-11). Idempotente.
-- Dos series sintéticas de MINSUR del 23/10/2026, una lectura cada 5 min y, entre dos de esos
-- puntos, una ráfaga de una lectura cada 10 s con un evento corto que el promedio aplanaría:
--   · QA-EQ-004 · O2 (06:00–08:00): el ejemplo real de la HU. Ráfaga 06:38:34–06:41:04; baja a
--     19.5 %vol (límite 19.5) a las 06:39:14 con «High threshold detected» y a las 06:39:24
--     «Peak reading» 19.5; a las 06:39:34 ya vuelve a 19.7. Los puntos de 06:35 y 06:40 son 20.9.
--   · QA-EQ-003 · H2S (08:00–10:00): ráfaga 09:00:10–09:02:40; cruza 10 ppm a las 09:01:10
--     (10.4, «High threshold detected»), pico 12.6 a las 09:01:40 («Peak reading») y baja de 10
--     a las 09:02:10. Los puntos de 09:00 y 09:05 son 1.0 ppm.
WITH prog AS (SELECT id FROM programas WHERE codigo = 'MINSUR'),
imp AS (
  INSERT INTO gas_importaciones (programa_id, nombre_archivo, origen, tipo_export, filas_total, filas_importadas, desde, hasta)
  SELECT id, 'QA_SIG-827_eventos_rafagas.xlsx', 'blackline', 'largo', 0, 0, '2026-10-23 06:00', '2026-10-23 10:00' FROM prog
  WHERE NOT EXISTS (SELECT 1 FROM gas_importaciones WHERE nombre_archivo = 'QA_SIG-827_eventos_rafagas.xlsx')
  RETURNING id, programa_id
),
o2 AS (
  SELECT 'O2'::text AS gas, 'QA-EQ-004'::text AS equipo, '%vol'::text AS unidad,
         timestamp '2026-10-23 06:00' + n * interval '5 minutes' AS ts, 20.9::numeric AS valor, NULL::text AS evento, 'o2-n' || n AS k
  FROM generate_series(0, 24) AS n
  UNION ALL
  SELECT 'O2', 'QA-EQ-004', '%vol', timestamp '2026-10-23 06:38:34' + r.i * interval '10 seconds', r.v, r.e, 'o2-r' || r.i
  FROM (VALUES (0, 20.9, NULL), (1, 20.5, NULL), (2, 20.1, NULL), (3, 19.8, NULL),
               (4, 19.5, 'High threshold detected'), (5, 19.5, 'Peak reading'), (6, 19.7, NULL), (7, 20.0, NULL),
               (8, 20.3, NULL), (9, 20.6, NULL), (10, 20.8, NULL), (11, 20.9, NULL), (12, 20.9, NULL),
               (13, 20.9, NULL), (14, 20.9, NULL), (15, 20.9, NULL)) AS r(i, v, e)
),
h2s AS (
  SELECT 'H2S'::text AS gas, 'QA-EQ-003'::text AS equipo, 'ppm'::text AS unidad,
         timestamp '2026-10-23 08:00' + n * interval '5 minutes' AS ts, 1.0::numeric AS valor, NULL::text AS evento, 'h2s-n' || n AS k
  FROM generate_series(0, 24) AS n
  UNION ALL
  SELECT 'H2S', 'QA-EQ-003', 'ppm', timestamp '2026-10-23 09:00:10' + r.i * interval '10 seconds', r.v, r.e, 'h2s-r' || r.i
  FROM (VALUES (0, 1.4, NULL), (1, 3.0, NULL), (2, 5.8, NULL), (3, 8.1, NULL), (4, 9.6, NULL),
               (5, 9.9, NULL), (6, 10.4, 'High threshold detected'), (7, 11.5, NULL), (8, 12.2, NULL),
               (9, 12.6, 'Peak reading'), (10, 11.8, NULL), (11, 10.3, NULL), (12, 9.1, NULL), (13, 6.2, NULL),
               (14, 3.5, NULL), (15, 1.8, NULL)) AS r(i, v, e)
),
filas AS (SELECT * FROM o2 UNION ALL SELECT * FROM h2s)
INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, origen, usuario, fecha_local, valor, unidad, evento, eventos, es_prueba, hash)
SELECT imp.programa_id, imp.id, f.gas, f.equipo, 'blackline', 'QA SIG-827', f.ts, f.valor, f.unidad, f.evento,
       CASE WHEN f.evento IS NULL THEN '{}'::text[] ELSE ARRAY[f.evento] END, FALSE, md5('sig827-' || f.k)
FROM imp, filas f;
