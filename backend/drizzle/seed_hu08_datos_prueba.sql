-- =============================================================================
-- HU-08 — Datos de prueba habilitaciones (pgAdmin)
-- Usa tablas TEMP para que todos los INSERT compartan los mismos IDs.
-- =============================================================================

-- PASO 0: Catálogo (idempotente)
INSERT INTO tipos_habilitacion (sede_minera_id, nombre, descripcion, dias_validez, obligatorio, activo)
SELECT s.id, v.nombre, v.descripcion, v.dias_validez, v.obligatorio, TRUE
FROM sedes_mineras s
CROSS JOIN (
  VALUES
    ('SCTR', 'Seguro Complementario de Trabajo de Riesgo', 365::smallint, TRUE),
    ('Inducción SOMA', 'Inducción de seguridad y medio ambiente', 365::smallint, TRUE)
) AS v(nombre, descripcion, dias_validez, obligatorio)
WHERE s.activa = TRUE
ON CONFLICT (sede_minera_id, nombre) DO NOTHING;

INSERT INTO tipos_habilitacion (sede_minera_id, nombre, descripcion, dias_validez, obligatorio, activo)
SELECT s.id,
       'Anexo 4 - Certificado de Aptitud',
       'Certificado médico ocupacional',
       365::smallint, TRUE, TRUE
FROM sedes_mineras s
WHERE s.activa = TRUE
  AND s.nombre = (SELECT nombre FROM sedes_mineras WHERE activa = TRUE ORDER BY nombre ASC LIMIT 1)
ON CONFLICT (sede_minera_id, nombre) DO NOTHING;

-- PASO 1: Tablas temporales de referencia
DROP TABLE IF EXISTS tmp_hu08_sede_a;
DROP TABLE IF EXISTS tmp_hu08_sede_b;
DROP TABLE IF EXISTS tmp_hu08_t1;
DROP TABLE IF EXISTS tmp_hu08_t2;
DROP TABLE IF EXISTS tmp_hu08_t3;
DROP TABLE IF EXISTS tmp_hu08_t4;

CREATE TEMP TABLE tmp_hu08_sede_a AS
SELECT id FROM sedes_mineras WHERE activa = TRUE ORDER BY nombre ASC LIMIT 1;

CREATE TEMP TABLE tmp_hu08_sede_b AS
SELECT id FROM sedes_mineras WHERE activa = TRUE ORDER BY nombre ASC OFFSET 1 LIMIT 1;

CREATE TEMP TABLE tmp_hu08_t1 AS
SELECT id FROM (
  SELECT id, ROW_NUMBER() OVER (ORDER BY apellidos, nombres) AS rn
  FROM personal WHERE activo = TRUE
) x WHERE rn = 1;

CREATE TEMP TABLE tmp_hu08_t2 AS
SELECT id FROM (
  SELECT id, ROW_NUMBER() OVER (ORDER BY apellidos, nombres) AS rn
  FROM personal WHERE activo = TRUE
) x WHERE rn = 2;

CREATE TEMP TABLE tmp_hu08_t3 AS
SELECT id FROM (
  SELECT id, ROW_NUMBER() OVER (ORDER BY apellidos, nombres) AS rn
  FROM personal WHERE activo = TRUE
) x WHERE rn = 3;

CREATE TEMP TABLE tmp_hu08_t4 AS
SELECT id FROM (
  SELECT id, ROW_NUMBER() OVER (ORDER BY apellidos, nombres) AS rn
  FROM personal WHERE activo = TRUE
) x WHERE rn = 4;

-- PASO 2 (opcional): limpiar habilitaciones de esos 4 trabajadores
DELETE FROM personal_habilitaciones
WHERE personal_id IN (
  SELECT id FROM tmp_hu08_t1
  UNION SELECT id FROM tmp_hu08_t2
  UNION SELECT id FROM tmp_hu08_t3
  UNION SELECT id FROM tmp_hu08_t4
);

-- ── T1: Todo vigente (todas las sedes activas) ───────────────────────────────
INSERT INTO personal_habilitaciones (personal_id, tipo_habilitacion_id, fecha_emision, fecha_vencimiento, vigente, archivo_pdf_url, archivo_pdf_nombre)
SELECT t.id, th.id, CURRENT_DATE - 180, CURRENT_DATE + 200, TRUE, '/uploads/habilitaciones/demo-t1.pdf', 'demo-t1.pdf'
FROM tmp_hu08_t1 t
JOIN tipos_habilitacion th ON th.nombre IN ('SCTR', 'Inducción SOMA') AND th.activo = TRUE
JOIN sedes_mineras s ON s.id = th.sede_minera_id AND s.activa = TRUE;

INSERT INTO personal_habilitaciones (personal_id, tipo_habilitacion_id, fecha_emision, fecha_vencimiento, vigente, archivo_pdf_url, archivo_pdf_nombre)
SELECT t.id, th.id, CURRENT_DATE - 90, CURRENT_DATE + 300, TRUE, '/uploads/habilitaciones/demo-t1-anexo.pdf', 'anexo4-t1.pdf'
FROM tmp_hu08_t1 t
JOIN tmp_hu08_sede_a sa ON TRUE
JOIN tipos_habilitacion th ON th.sede_minera_id = sa.id
  AND th.nombre = 'Anexo 4 - Certificado de Aptitud' AND th.activo = TRUE;

-- ── T2: No apto sede A (Anexo 4 vencido), apto sede B ────────────────────────
INSERT INTO personal_habilitaciones (personal_id, tipo_habilitacion_id, fecha_emision, fecha_vencimiento, vigente, archivo_pdf_url, archivo_pdf_nombre)
SELECT t.id, th.id, CURRENT_DATE - 400, CURRENT_DATE - 45, TRUE, '/uploads/habilitaciones/demo-t2-anexo-vencido.pdf', 'anexo4-vencido.pdf'
FROM tmp_hu08_t2 t
JOIN tmp_hu08_sede_a sa ON TRUE
JOIN tipos_habilitacion th ON th.sede_minera_id = sa.id AND th.nombre = 'Anexo 4 - Certificado de Aptitud';

INSERT INTO personal_habilitaciones (personal_id, tipo_habilitacion_id, fecha_emision, fecha_vencimiento, vigente, archivo_pdf_url, archivo_pdf_nombre)
SELECT t.id, th.id, CURRENT_DATE - 100, CURRENT_DATE + 250, TRUE, '/uploads/habilitaciones/demo-t2-sctr.pdf', 'sctr.pdf'
FROM tmp_hu08_t2 t
JOIN tmp_hu08_sede_a sa ON TRUE
JOIN tipos_habilitacion th ON th.sede_minera_id = sa.id AND th.nombre = 'SCTR';

INSERT INTO personal_habilitaciones (personal_id, tipo_habilitacion_id, fecha_emision, fecha_vencimiento, vigente, archivo_pdf_url, archivo_pdf_nombre)
SELECT t.id, th.id, CURRENT_DATE - 60, CURRENT_DATE + 300, TRUE, '/uploads/habilitaciones/demo-t2-ind.pdf', 'induccion.pdf'
FROM tmp_hu08_t2 t
JOIN tmp_hu08_sede_a sa ON TRUE
JOIN tipos_habilitacion th ON th.sede_minera_id = sa.id AND th.nombre = 'Inducción SOMA';

INSERT INTO personal_habilitaciones (personal_id, tipo_habilitacion_id, fecha_emision, fecha_vencimiento, vigente, archivo_pdf_url, archivo_pdf_nombre)
SELECT t.id, th.id, CURRENT_DATE - 120, CURRENT_DATE + 200, TRUE, '/uploads/habilitaciones/demo-t2-sedeB.pdf', 'sctr-sedeB.pdf'
FROM tmp_hu08_t2 t
JOIN tmp_hu08_sede_b sb ON TRUE
JOIN tipos_habilitacion th ON th.sede_minera_id = sb.id AND th.nombre IN ('SCTR', 'Inducción SOMA');

INSERT INTO personal_habilitaciones (personal_id, tipo_habilitacion_id, fecha_emision, fecha_vencimiento, vigente, archivo_pdf_url, archivo_pdf_nombre)
SELECT t.id, th.id, CURRENT_DATE - 800, CURRENT_DATE - 500, FALSE, '/uploads/habilitaciones/demo-t2-anexo-archivo.pdf', 'anexo4-anterior.pdf'
FROM tmp_hu08_t2 t
JOIN tmp_hu08_sede_a sa ON TRUE
JOIN tipos_habilitacion th ON th.sede_minera_id = sa.id AND th.nombre = 'Anexo 4 - Certificado de Aptitud';

-- ── T3: SCTR por vencer (10 días) en sede A ───────────────────────────────────
INSERT INTO personal_habilitaciones (personal_id, tipo_habilitacion_id, fecha_emision, fecha_vencimiento, vigente, archivo_pdf_url, archivo_pdf_nombre)
SELECT t.id, th.id, CURRENT_DATE - 355, CURRENT_DATE + 10, TRUE, '/uploads/habilitaciones/demo-t3-sctr.pdf', 'sctr-por-vencer.pdf'
FROM tmp_hu08_t3 t
JOIN tmp_hu08_sede_a sa ON TRUE
JOIN tipos_habilitacion th ON th.sede_minera_id = sa.id AND th.nombre = 'SCTR';

INSERT INTO personal_habilitaciones (personal_id, tipo_habilitacion_id, fecha_emision, fecha_vencimiento, vigente, archivo_pdf_url, archivo_pdf_nombre)
SELECT t.id, th.id, CURRENT_DATE - 30, CURRENT_DATE + 335, TRUE, '/uploads/habilitaciones/demo-t3-ind.pdf', 'induccion.pdf'
FROM tmp_hu08_t3 t
JOIN tmp_hu08_sede_a sa ON TRUE
JOIN tipos_habilitacion th ON th.sede_minera_id = sa.id AND th.nombre = 'Inducción SOMA';

INSERT INTO personal_habilitaciones (personal_id, tipo_habilitacion_id, fecha_emision, fecha_vencimiento, vigente, archivo_pdf_url, archivo_pdf_nombre)
SELECT t.id, th.id, CURRENT_DATE - 200, CURRENT_DATE + 165, TRUE, '/uploads/habilitaciones/demo-t3-anexo.pdf', 'anexo4.pdf'
FROM tmp_hu08_t3 t
JOIN tmp_hu08_sede_a sa ON TRUE
JOIN tipos_habilitacion th ON th.sede_minera_id = sa.id AND th.nombre = 'Anexo 4 - Certificado de Aptitud';

-- ── T4: Falta SCTR en sede B; SCTR vencido en sede A ─────────────────────────
INSERT INTO personal_habilitaciones (personal_id, tipo_habilitacion_id, fecha_emision, fecha_vencimiento, vigente, archivo_pdf_url, archivo_pdf_nombre)
SELECT t.id, th.id, CURRENT_DATE - 45, CURRENT_DATE + 320, TRUE, '/uploads/habilitaciones/demo-t4-ind.pdf', 'induccion-sedeB.pdf'
FROM tmp_hu08_t4 t
JOIN tmp_hu08_sede_b sb ON TRUE
JOIN tipos_habilitacion th ON th.sede_minera_id = sb.id AND th.nombre = 'Inducción SOMA';

INSERT INTO personal_habilitaciones (personal_id, tipo_habilitacion_id, fecha_emision, fecha_vencimiento, vigente, archivo_pdf_url, archivo_pdf_nombre)
SELECT t.id, th.id, CURRENT_DATE - 500, CURRENT_DATE - 20, TRUE, '/uploads/habilitaciones/demo-t4-sctr-vencido.pdf', 'sctr-vencido.pdf'
FROM tmp_hu08_t4 t
JOIN tmp_hu08_sede_a sa ON TRUE
JOIN tipos_habilitacion th ON th.sede_minera_id = sa.id AND th.nombre = 'SCTR';

-- PASO 2b: Corregir estado en BD si quedó sin_documento con fechas cargadas
UPDATE personal_habilitaciones ph
SET estado = CASE
  WHEN ph.fecha_vencimiento IS NULL THEN 'vigente'::estado_habilitacion
  WHEN ph.fecha_vencimiento < CURRENT_DATE THEN 'vencida'::estado_habilitacion
  WHEN ph.fecha_vencimiento <= CURRENT_DATE + INTERVAL '15 days' THEN 'por_vencer'::estado_habilitacion
  ELSE 'vigente'::estado_habilitacion
END,
updated_at = NOW()
WHERE ph.fecha_emision IS NOT NULL
  AND (ph.estado = 'sin_documento'::estado_habilitacion OR ph.estado IS NULL);

-- PASO 3: Verificación
SELECT
  p.dni,
  p.nombres || ' ' || p.apellidos AS trabajador,
  sm.nombre AS sede,
  th.nombre AS documento,
  ph.fecha_vencimiento,
  ph.estado,
  ph.vigente
FROM personal_habilitaciones ph
JOIN personal p ON p.id = ph.personal_id
JOIN tipos_habilitacion th ON th.id = ph.tipo_habilitacion_id
JOIN sedes_mineras sm ON sm.id = th.sede_minera_id
WHERE ph.personal_id IN (
  SELECT id FROM tmp_hu08_t1 UNION ALL SELECT id FROM tmp_hu08_t2
  UNION ALL SELECT id FROM tmp_hu08_t3 UNION ALL SELECT id FROM tmp_hu08_t4
)
ORDER BY p.apellidos, sm.nombre, th.nombre, ph.vigente DESC;
