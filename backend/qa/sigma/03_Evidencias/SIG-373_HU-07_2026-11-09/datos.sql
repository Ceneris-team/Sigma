-- Datos SOLO para la base local sigma_qa_local (SIG-373 · HU-07). Idempotente.
-- Un detector sintético de MINSUR con tres gases el 30/10/2026, 06:00–14:00, una lectura cada 5 min:
--   · QA-EQ-008 · H2S: 1 ppm; sube a 12.4 ppm a las 09:00 y 09:05 («High threshold detected»).
--   · QA-EQ-008 · O2: 20.9 %vol; baja a 19.0 a las 11:00 y 11:05.
--   · QA-EQ-008 · SO2: 0.2 ppm, sin alarmas.
-- Sirve para probar que el filtro de gas (y el de equipo y fechas) se conserva al cambiar de pestaña.
WITH prog AS (SELECT id FROM programas WHERE codigo = 'MINSUR'),
imp AS (
  INSERT INTO gas_importaciones (programa_id, nombre_archivo, origen, tipo_export, filas_total, filas_importadas, desde, hasta)
  SELECT id, 'QA_SIG-373_tres_gases.xlsx', 'blackline', 'largo', 0, 0, '2026-10-30 06:00', '2026-10-30 14:00' FROM prog
  WHERE NOT EXISTS (SELECT 1 FROM gas_importaciones WHERE nombre_archivo = 'QA_SIG-373_tres_gases.xlsx')
  RETURNING id, programa_id
),
base AS (SELECT n, timestamp '2026-10-30 06:00' + n * interval '5 minutes' AS ts FROM generate_series(0, 96) AS n),
filas AS (
  SELECT 'H2S'::text gas, 'ppm'::text unidad, ts, CASE WHEN n IN (36, 37) THEN 12.4 ELSE 1.0 END::numeric valor,
         CASE WHEN n = 36 THEN 'High threshold detected' END::text evento, 'h2s-' || n k FROM base
  UNION ALL
  SELECT 'O2', '%vol', ts, CASE WHEN n IN (60, 61) THEN 19.0 ELSE 20.9 END,
         CASE WHEN n = 60 THEN 'Low threshold detected' END, 'o2-' || n FROM base
  UNION ALL
  SELECT 'SO2', 'ppm', ts, 0.2, NULL, 'so2-' || n FROM base
)
INSERT INTO gas_lecturas (programa_id, importacion_id, gas, equipo, origen, usuario, fecha_local, valor, unidad, evento, eventos, es_prueba, hash)
SELECT imp.programa_id, imp.id, f.gas, 'QA-EQ-008', 'blackline', 'QA SIG-373', f.ts, f.valor, f.unidad, f.evento,
       CASE WHEN f.evento IS NULL THEN '{}'::text[] ELSE ARRAY[f.evento] END, FALSE, md5('sig373-' || f.k)
FROM imp, filas f;
SELECT gas, count(*), min(fecha_local), max(fecha_local) FROM gas_lecturas WHERE equipo = 'QA-EQ-008' GROUP BY gas ORDER BY gas;
