-- HU-Traslado: soporte para registrar días de traslado como fechas individuales
-- (no como bloque continuo al inicio del proyecto).
--
-- El modelo cronograma_dias ya soporta tipo_dia='traslado' desde migraciones
-- anteriores (enums tipo_dia_cronograma). Esta migración:
--   1. Garantiza que la columna proyectos.dias_traslado existe (defensivo)
--   2. Agrega un índice sobre (proyecto_id, fecha) para cronograma_dias
--      que mejora el lookup de días de traslado
--   3. Sincroniza proyectos.dias_traslado con el conteo real de días registrados
--      para que la UI muestre siempre el número correcto

-- 1. Defensivo: asegurar que la columna existe
ALTER TABLE proyectos
  ADD COLUMN IF NOT EXISTS dias_traslado smallint;

-- 2. Índice compuesto (proyecto_id, fecha) en cronograma_dias
CREATE INDEX IF NOT EXISTS idx_cronograma_dias_proyecto_fecha
  ON cronograma_dias (proyecto_id, fecha);

-- 3. Sincronizar proyectos.dias_traslado con el conteo real de cronograma_dias
UPDATE proyectos p
SET dias_traslado = COALESCE(sub.n, 0)
FROM (
  SELECT proyecto_id, COUNT(*)::smallint AS n
  FROM cronograma_dias
  WHERE tipo_dia = 'traslado'
  GROUP BY proyecto_id
) sub
WHERE p.id = sub.proyecto_id
  AND (p.dias_traslado IS NULL OR p.dias_traslado <> sub.n);

-- Para proyectos sin días de traslado registrados, asegurar 0
UPDATE proyectos
SET dias_traslado = 0
WHERE dias_traslado IS NULL;
