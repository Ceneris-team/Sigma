-- Asignar área del catálogo a personal sin area_nombre (registros previos al import Excel).
WITH areas AS (
  SELECT unnest(ARRAY[
    'Administración',
    'Almacen',
    'Capital Humano',
    'Equipos',
    'Escuela',
    'Gerencia de Operaciones',
    'Ingenieria',
    'Operaciones',
    'OT',
    'Pervol',
    'Planeamiento',
    'Productividad',
    'SSOMA',
    'T.I'
  ]::varchar[]) AS nombre,
  generate_series(0, 13) AS idx
),
pendientes AS (
  SELECT
    id,
    (ROW_NUMBER() OVER (ORDER BY id) - 1) % 14 AS idx_mod
  FROM personal
  WHERE area_nombre IS NULL OR TRIM(area_nombre) = ''
)
UPDATE personal p
SET area_nombre = a.nombre,
    updated_at = now()
FROM pendientes sub
JOIN areas a ON a.idx = sub.idx_mod
WHERE p.id = sub.id;
