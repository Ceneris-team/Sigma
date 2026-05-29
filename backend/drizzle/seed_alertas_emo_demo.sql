-- =============================================================================
-- Demo: alertas de vencimiento EMO (pantalla /personal/alertas)
-- Idempotente: una fila por (emo, días anticipación, leída).
-- =============================================================================

WITH emos_activos AS (
  SELECT DISTINCT ON (e.personal_id)
    e.id AS emo_id,
    e.personal_id,
    p.dni
  FROM emos e
  INNER JOIN personal p ON p.id = e.personal_id
  WHERE e.vigente = TRUE
    AND p.activo = TRUE
    AND e.fecha_vencimiento IS NOT NULL
  ORDER BY e.personal_id, e.fecha_vencimiento DESC NULLS LAST
),
numerados AS (
  SELECT
    emo_id,
    personal_id,
    dni,
    row_number() OVER (ORDER BY dni) AS rn
  FROM emos_activos
)
INSERT INTO alertas_emo (
  tipo_entidad, entidad_id, dias_anticipacion, enviada_en, leida, personal_id, created_at
)
SELECT
  'personal_emo',
  n.emo_id,
  f.dias,
  f.enviada_en,
  f.leida,
  n.personal_id,
  f.enviada_en
FROM numerados n
INNER JOIN (
  VALUES
    -- No leídas (8)
    (1,  30, NOW() - INTERVAL '6 days',  FALSE),
    (2,  15, NOW() - INTERVAL '4 days',  FALSE),
    (3,  30, NOW() - INTERVAL '3 days',  FALSE),
    (4,  15, NOW() - INTERVAL '2 days',  FALSE),
    (5,  30, NOW() - INTERVAL '1 day',   FALSE),
    (6,  15, NOW() - INTERVAL '12 hours', FALSE),
    (7,  30, NOW() - INTERVAL '8 hours',  FALSE),
    (8,  15, NOW() - INTERVAL '3 hours',  FALSE),
    -- Atendidas (6)
    (9,  30, NOW() - INTERVAL '20 days', TRUE),
    (10, 15, NOW() - INTERVAL '16 days', TRUE),
    (11, 30, NOW() - INTERVAL '12 days', TRUE),
    (12, 15, NOW() - INTERVAL '10 days', TRUE),
    (13, 30, NOW() - INTERVAL '7 days',  TRUE),
    (14, 15, NOW() - INTERVAL '5 days',  TRUE)
) AS f(rn, dias, enviada_en, leida) ON f.rn = n.rn
WHERE n.rn <= 14
  AND NOT EXISTS (
    SELECT 1
    FROM alertas_emo a
    WHERE a.entidad_id = n.emo_id
      AND a.dias_anticipacion = f.dias
      AND a.leida = f.leida
  );
