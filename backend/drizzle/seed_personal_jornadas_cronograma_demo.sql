-- =============================================================================
-- Demo: fechas de proyecto y jornadas de campo DISTINTAS por trabajador
-- (Ver personal → pestaña Calendario / bloque Proyecto actual)
--
-- No es error de la app: antes muchos compartían el mismo proyecto con las
-- mismas fecha_inicio/fecha_fin (seed HU-10) o el mismo rango al registrar 67 jornadas.
-- Idempotente: ON CONFLICT en jornadas; updates seguros en proyectos asignados.
-- =============================================================================

-- 1) Proyectos activos con rangos distintos (si existen por código)
UPDATE proyectos SET
  fecha_inicio = CURRENT_DATE - 45,
  fecha_fin = CURRENT_DATE + 75,
  updated_at = NOW()
WHERE codigo = 'HU10-PROY-001';

UPDATE proyectos SET
  fecha_inicio = CURRENT_DATE - 20,
  fecha_fin = CURRENT_DATE + 110,
  updated_at = NOW()
WHERE codigo = 'HU10-PROY-002';

UPDATE proyectos SET
  fecha_inicio = CURRENT_DATE + 15,
  fecha_fin = CURRENT_DATE + 140,
  updated_at = NOW()
WHERE codigo = 'HU10-PROY-003';

-- Proyecto del cronograma (ajusta si tu código es otro)
UPDATE proyectos SET
  fecha_inicio = CURRENT_DATE - 10,
  fecha_fin = CURRENT_DATE + 95,
  updated_at = NOW()
WHERE codigo = 'PROJ-2026-0002';

-- 2) Fecha de asignación distinta por persona (mismo proyecto, distinto "desde")
UPDATE proyecto_personal pp
SET fecha_asignacion = sub.nueva_fecha
FROM (
  SELECT
    pp2.id,
    (p.fecha_inicio + (
      row_number() OVER (PARTITION BY pp2.proyecto_id ORDER BY per.dni)::int * 7
    ))::date AS nueva_fecha
  FROM proyecto_personal pp2
  JOIN personal per ON per.id = pp2.personal_id
  JOIN proyectos p ON p.id = pp2.proyecto_id
  WHERE pp2.fecha_desasignacion IS NULL
    AND per.activo = TRUE
) sub
WHERE pp.id = sub.id;

-- 3) Bloques de cronograma por proyecto (si no tiene ninguno)
INSERT INTO cronograma_bloques (proyecto_id, tipo_bloque, fecha_inicio, fecha_fin, orden, notas)
SELECT p.id, v.tipo_bloque::tipo_bloque_cronograma, p.fecha_inicio + v.ini::int, p.fecha_inicio + v.fin::int, v.orden, v.notas
FROM proyectos p
CROSS JOIN (
  VALUES
    ('traslado',  0,  4, 1, 'Traslado inicial'),
    ('induccion', 5,  9, 2, 'Inducción en sitio'),
    ('campo',    10, 70, 3, 'Bloque de campo'),
    ('gabinete', 71, 85, 4, 'Gabinete / informes')
) AS v(tipo_bloque, ini, fin, orden, notas)
WHERE p.estado IN ('activo', 'en_planificacion')
  AND NOT EXISTS (SELECT 1 FROM cronograma_bloques cb WHERE cb.proyecto_id = p.id)
  AND p.fecha_fin >= p.fecha_inicio + v.fin;

-- 4) Jornadas de campo variadas por trabajador (hasta 20; desfase de 3 días entre personas)
WITH asignados AS (
  SELECT
    per.id AS personal_id,
    per.dni,
    pp.proyecto_id,
    GREATEST(p.fecha_inicio, CURRENT_DATE - 30)::date AS base_ini,
    p.fecha_fin AS proy_fin,
    (row_number() OVER (ORDER BY per.dni) - 1)::int AS idx
  FROM proyecto_personal pp
  JOIN personal per ON per.id = pp.personal_id
  JOIN proyectos p ON p.id = pp.proyecto_id
  WHERE pp.fecha_desasignacion IS NULL
    AND per.activo = TRUE
    AND per.disponibilidad IN ('asignado', 'gabinete')
  LIMIT 20
),
dias AS (
  SELECT generate_series(0, 19) AS n
)
INSERT INTO jornadas_campo (personal_id, proyecto_id, fecha, horas_jornada, genera_descanso, notas)
SELECT
  a.personal_id,
  a.proyecto_id,
  (a.base_ini + (a.idx * 3) + d.n)::date,
  CASE WHEN d.n % 5 = 0 THEN 12 ELSE 8 END,
  TRUE,
  'Demo cronograma — ' || a.dni
FROM asignados a
CROSS JOIN dias d
WHERE (a.base_ini + (a.idx * 3) + d.n)::date <= a.proy_fin
ON CONFLICT (personal_id, fecha) DO NOTHING;
