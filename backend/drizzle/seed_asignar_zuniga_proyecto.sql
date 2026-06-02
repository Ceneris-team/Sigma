-- Asignar a JESÚS FRANCISCO ZÚÑIGA VILLANUEVA a proyecto activo (idempotente)
-- Proyecto preferido: HU45-DEMO-001; si no existe, el más reciente activo.

DROP TABLE IF EXISTS tmp_zuniga;
CREATE TEMP TABLE tmp_zuniga AS
SELECT p.id, p.nombres, p.apellidos, p.dni
FROM personal p
WHERE p.activo = TRUE
  AND (
    UPPER(TRIM(p.nombres || ' ' || p.apellidos)) LIKE '%JESUS%ZUÑIGA%VILLANUEVA%'
    OR UPPER(TRIM(p.nombres || ' ' || p.apellidos)) LIKE '%JESUS%ZUNIGA%VILLANUEVA%'
    OR (UPPER(p.nombres) LIKE '%JESUS%' AND UPPER(p.nombres) LIKE '%FRANCISCO%'
        AND UPPER(p.apellidos) LIKE '%VILLANUEVA%'
        AND (UPPER(p.apellidos) LIKE '%ZUÑIGA%' OR UPPER(p.apellidos) LIKE '%ZUNIGA%'))
  )
LIMIT 1;

DROP TABLE IF EXISTS tmp_proy_zuniga;
CREATE TEMP TABLE tmp_proy_zuniga AS
SELECT id, codigo, nombre, fecha_inicio
FROM proyectos
WHERE estado = 'activo'
ORDER BY CASE WHEN codigo = 'HU45-DEMO-001' THEN 0 ELSE 1 END, fecha_inicio DESC
LIMIT 1;

INSERT INTO proyecto_personal (proyecto_id, personal_id, rol_en_proyecto, fecha_asignacion)
SELECT pr.id, z.id, 'Monitorista de campo', pr.fecha_inicio
FROM tmp_zuniga z
CROSS JOIN tmp_proy_zuniga pr
WHERE NOT EXISTS (
  SELECT 1 FROM proyecto_personal pp
  WHERE pp.proyecto_id = pr.id
    AND pp.personal_id = z.id
    AND pp.fecha_desasignacion IS NULL
);

UPDATE personal p
SET disponibilidad = 'asignado', updated_at = NOW()
FROM tmp_zuniga z
WHERE p.id = z.id;

SELECT p.id, p.dni, p.nombres, p.apellidos, p.disponibilidad,
       pr.codigo, pr.nombre AS proyecto, pp.fecha_asignacion::text
FROM tmp_zuniga z
JOIN personal p ON p.id = z.id
LEFT JOIN proyecto_personal pp ON pp.personal_id = p.id AND pp.fecha_desasignacion IS NULL
LEFT JOIN proyectos pr ON pr.id = pp.proyecto_id;
