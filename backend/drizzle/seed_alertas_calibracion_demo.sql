-- =============================================================================
-- Demo: alertas de calibración (pantalla /equipos/alertas)
-- Tabla: alertas_vencimiento · tipo_entidad = equipo_calibracion
-- entidad_id = equipos.id
-- Idempotente: no duplica alerta activa (equipo + tipo_alerta).
-- =============================================================================

WITH equipos_cert AS (
  SELECT DISTINCT ON (c.equipo_id)
    eq.id AS equipo_id,
    eq.numero_serie
  FROM certificados_calibracion c
  INNER JOIN equipos eq ON eq.id = c.equipo_id
  WHERE c.vigente = TRUE
    AND eq.activo = TRUE
    AND c.fecha_vencimiento IS NOT NULL
  ORDER BY c.equipo_id, c.fecha_vencimiento DESC NULLS LAST
),
numerados AS (
  SELECT
    equipo_id,
    numero_serie,
    row_number() OVER (ORDER BY numero_serie) AS rn
  FROM equipos_cert
)
INSERT INTO alertas_vencimiento (
  tipo_entidad, entidad_id, tipo_alerta, enviada_en, email_destino, leida
)
SELECT
  'equipo_calibracion',
  n.equipo_id,
  f.tipo_alerta::tipo_alerta_vencimiento,
  f.enviada_en,
  'gestion.calibracion@sigma.demo',
  FALSE
FROM numerados n
INNER JOIN (
  VALUES
    (1, 'por_vencer', NOW() - INTERVAL '4 days'),
    (2, 'por_vencer', NOW() - INTERVAL '2 days'),
    (3, 'por_vencer', NOW() - INTERVAL '1 day'),
    (4, 'vencida',    NOW() - INTERVAL '6 days'),
    (5, 'vencida',    NOW() - INTERVAL '3 days')
) AS f(rn, tipo_alerta, enviada_en) ON f.rn = n.rn
WHERE n.rn <= 5
  AND NOT EXISTS (
    SELECT 1
    FROM alertas_vencimiento a
    WHERE a.tipo_entidad = 'equipo_calibracion'
      AND a.entidad_id = n.equipo_id
      AND a.tipo_alerta = f.tipo_alerta::tipo_alerta_vencimiento
      AND a.leida = FALSE
  );
