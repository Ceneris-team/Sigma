-- Días de traslado/inducción por proyecto (independientes del catálogo de sede)
ALTER TABLE proyectos
  ADD COLUMN IF NOT EXISTS dias_traslado smallint,
  ADD COLUMN IF NOT EXISTS dias_induccion smallint;

-- Proyectos con cronograma ya activado: derivar desde bloques guardados
UPDATE proyectos p
SET
  dias_traslado = COALESCE(sub.traslado, 0),
  dias_induccion = COALESCE(sub.induccion, 0)
FROM (
  SELECT
    cb.proyecto_id,
    MAX(
      CASE WHEN cb.tipo_bloque = 'traslado'
        THEN (cb.fecha_fin::date - cb.fecha_inicio::date + 1)
      END
    ) AS traslado,
    MAX(
      CASE WHEN cb.tipo_bloque = 'induccion'
        THEN (cb.fecha_fin::date - cb.fecha_inicio::date + 1)
      END
    ) AS induccion
  FROM cronograma_bloques cb
  GROUP BY cb.proyecto_id
) sub
WHERE p.id = sub.proyecto_id
  AND (p.dias_traslado IS NULL OR p.dias_induccion IS NULL);
