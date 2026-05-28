-- =============================================================================
-- HU-08 — Completar habilitaciones para TODO el personal activo
-- - Catálogo SCTR + Inducción + Anexo 4 en TODAS las sedes activas
-- - Inserta documento vigente donde falte (nadie queda "sin documento")
-- - En 1 sede "aleatoria" (estable por hash): SCTR/Anexo vencidos en ~50% del personal
-- - En el resto del país: ~8% con Inducción "por vencer" (10 días)
-- Idempotente: no duplica si ya hay registro vigente (solo actualiza escenarios de prueba)
-- =============================================================================

-- 0) Catálogo en todas las sedes activas
INSERT INTO tipos_habilitacion (sede_minera_id, nombre, descripcion, dias_validez, obligatorio, activo)
SELECT s.id, v.nombre, v.descripcion, v.dias_validez, v.obligatorio, TRUE
FROM sedes_mineras s
CROSS JOIN (
  VALUES
    ('SCTR', 'Seguro Complementario de Trabajo de Riesgo', 365::smallint, TRUE),
    ('Inducción SOMA', 'Inducción de seguridad y medio ambiente', 365::smallint, TRUE),
    ('Anexo 4 - Certificado de Aptitud', 'Certificado médico ocupacional', 365::smallint, TRUE)
) AS v(nombre, descripcion, dias_validez, obligatorio)
WHERE s.activa = TRUE
ON CONFLICT (sede_minera_id, nombre) DO NOTHING;

-- 1) Sede elegida para escenario "cliente con vencidas" (misma sede siempre en la misma BD)
DROP TABLE IF EXISTS tmp_hu08_sede_vencidas;
CREATE TEMP TABLE tmp_hu08_sede_vencidas AS
SELECT id, nombre
FROM sedes_mineras
WHERE activa = TRUE
ORDER BY abs(hashtext(id::text))
LIMIT 1;

-- 2) Insertar habilitación vigente donde NO exista una para ese trabajador + tipo
INSERT INTO personal_habilitaciones (
  personal_id, tipo_habilitacion_id, fecha_emision, fecha_vencimiento,
  vigente, archivo_pdf_url, archivo_pdf_nombre
)
SELECT
  p.id,
  th.id,
  CURRENT_DATE - (60 + abs(hashtext(p.id::text || th.id::text)) % 300),
  CASE
    -- Sede de prueba: ~50% con SCTR vencido
    WHEN sv.id IS NOT NULL AND th.sede_minera_id = sv.id AND th.nombre = 'SCTR'
         AND (abs(hashtext(p.id::text)) % 2) = 0
      THEN CURRENT_DATE - (20 + abs(hashtext(th.id::text)) % 40)
    -- Sede de prueba: ~30% con Anexo 4 vencido
    WHEN sv.id IS NOT NULL AND th.sede_minera_id = sv.id
         AND th.nombre = 'Anexo 4 - Certificado de Aptitud'
         AND (abs(hashtext(p.id::text || th.id::text)) % 10) < 3
      THEN CURRENT_DATE - (10 + abs(hashtext(p.id::text)) % 20)
    -- Global: ~8% Inducción por vencer
    WHEN th.nombre = 'Inducción SOMA'
         AND (abs(hashtext(p.id::text || th.id::text || 'pv')) % 12) = 0
      THEN CURRENT_DATE + 10
    ELSE CURRENT_DATE + (120 + abs(hashtext(p.id::text || th.id::text)) % 400)
  END,
  TRUE,
  '/uploads/habilitaciones/auto_' || left(replace(p.id::text, '-', ''), 8)
    || '_' || left(replace(th.id::text, '-', ''), 8) || '.pdf',
  'auto-' || left(th.nombre, 40) || '.pdf'
FROM personal p
CROSS JOIN tipos_habilitacion th
JOIN sedes_mineras s ON s.id = th.sede_minera_id AND s.activa = TRUE
LEFT JOIN tmp_hu08_sede_vencidas sv ON TRUE
WHERE p.activo = TRUE
  AND th.activo = TRUE
  AND th.obligatorio = TRUE
  AND NOT EXISTS (
    SELECT 1
    FROM personal_habilitaciones ph
    WHERE ph.personal_id = p.id
      AND ph.tipo_habilitacion_id = th.id
      AND ph.vigente = TRUE
  );

-- 3) Actualizar registros vigentes ya existentes en la sede de prueba (para test vencidas)
UPDATE personal_habilitaciones ph
SET
  fecha_emision = CURRENT_DATE - 420,
  fecha_vencimiento = CURRENT_DATE - (25 + abs(hashtext(ph.id::text)) % 60),
  updated_at = NOW()
FROM tipos_habilitacion th,
     tmp_hu08_sede_vencidas sv,
     personal p
WHERE ph.personal_id = p.id
  AND p.activo = TRUE
  AND ph.tipo_habilitacion_id = th.id
  AND th.sede_minera_id = sv.id
  AND th.nombre = 'SCTR'
  AND ph.vigente = TRUE
  AND (abs(hashtext(p.id::text)) % 2) = 0;

UPDATE personal_habilitaciones ph
SET
  fecha_emision = CURRENT_DATE - 380,
  fecha_vencimiento = CURRENT_DATE - (5 + abs(hashtext(ph.id::text)) % 30),
  updated_at = NOW()
FROM tipos_habilitacion th,
     tmp_hu08_sede_vencidas sv,
     personal p
WHERE ph.personal_id = p.id
  AND p.activo = TRUE
  AND ph.tipo_habilitacion_id = th.id
  AND th.sede_minera_id = sv.id
  AND th.nombre = 'Anexo 4 - Certificado de Aptitud'
  AND ph.vigente = TRUE
  AND (abs(hashtext(p.id::text || th.id::text)) % 10) < 3;

-- 4) Recalcular estado en BD (alineado al trigger)
UPDATE personal_habilitaciones ph
SET estado = CASE
  WHEN ph.fecha_vencimiento IS NULL THEN 'vigente'::estado_habilitacion
  WHEN ph.fecha_vencimiento < CURRENT_DATE THEN 'vencida'::estado_habilitacion
  WHEN ph.fecha_vencimiento <= CURRENT_DATE + INTERVAL '15 days' THEN 'por_vencer'::estado_habilitacion
  ELSE 'vigente'::estado_habilitacion
END,
updated_at = NOW()
WHERE ph.vigente = TRUE;

-- 5) Resumen: qué sede es la de vencidas y cuántos registros por estado
SELECT nombre AS sede_con_vencidas_de_prueba FROM tmp_hu08_sede_vencidas;

SELECT ph.estado, COUNT(*) AS total
FROM personal_habilitaciones ph
JOIN personal p ON p.id = ph.personal_id AND p.activo = TRUE
WHERE ph.vigente = TRUE
GROUP BY ph.estado
ORDER BY ph.estado;

SELECT
  p.dni,
  p.apellidos || ', ' || p.nombres AS trabajador,
  sm.nombre AS sede,
  COUNT(*) FILTER (WHERE ph.estado = 'vigente') AS vigentes,
  COUNT(*) FILTER (WHERE ph.estado = 'por_vencer') AS por_vencer,
  COUNT(*) FILTER (WHERE ph.estado = 'vencida') AS vencidas
FROM personal p
JOIN personal_habilitaciones ph ON ph.personal_id = p.id AND ph.vigente = TRUE
JOIN tipos_habilitacion th ON th.id = ph.tipo_habilitacion_id
JOIN sedes_mineras sm ON sm.id = th.sede_minera_id
WHERE p.activo = TRUE
GROUP BY p.id, p.dni, p.apellidos, p.nombres, sm.nombre
HAVING COUNT(*) FILTER (WHERE ph.estado = 'vencida') > 0
ORDER BY vencidas DESC, p.apellidos
LIMIT 25;
