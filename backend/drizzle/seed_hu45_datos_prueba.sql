-- =============================================================================
-- HU-45 — Datos de prueba: proyecto activo + mix + EMO/habilitaciones reemplazos
-- Ejecutar: npm run db:seed:hu45  (desde backend/)
-- No modifica la lógica de la aplicación.
-- =============================================================================

-- Catálogo habilitaciones (misma base que HU-08)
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
SELECT s.id, 'Anexo 4 - Certificado de Aptitud', 'Certificado médico ocupacional', 365::smallint, TRUE, TRUE
FROM sedes_mineras s
WHERE s.activa = TRUE
ON CONFLICT (sede_minera_id, nombre) DO NOTHING;

-- Referencias temporales
DROP TABLE IF EXISTS tmp_hu45_jocelyn;
DROP TABLE IF EXISTS tmp_hu45_sede;
DROP TABLE IF EXISTS tmp_hu45_cliente;
DROP TABLE IF EXISTS tmp_hu45_proyecto;
DROP TABLE IF EXISTS tmp_hu45_candidatos;

CREATE TEMP TABLE tmp_hu45_jocelyn AS
SELECT id, nombres, apellidos, sede_id, cargo
FROM personal
WHERE activo = TRUE
  AND (
    UPPER(TRIM(nombres || ' ' || apellidos)) LIKE '%JOCELYN%ARELLANO%'
    OR (UPPER(nombres) LIKE '%JOCELYN%' AND UPPER(apellidos) LIKE '%ARELLANO%')
    OR UPPER(apellidos) LIKE '%ARELLANO%CALIXTO%'
  )
LIMIT 1;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM tmp_hu45_jocelyn) THEN
    RAISE EXCEPTION 'No se encontró a JOCELYN ARELLANO CALIXTO en personal. Verifique el nombre en la BD.';
  END IF;
END $$;

CREATE TEMP TABLE tmp_hu45_sede AS
SELECT COALESCE(
  (SELECT sede_id FROM tmp_hu45_jocelyn WHERE sede_id IS NOT NULL LIMIT 1),
  (SELECT id FROM sedes_mineras WHERE activa = TRUE ORDER BY nombre LIMIT 1)
) AS id;

UPDATE personal p
SET sede_id = (SELECT id FROM tmp_hu45_sede), disponibilidad = 'asignado', updated_at = NOW()
FROM tmp_hu45_jocelyn j
WHERE p.id = j.id;

INSERT INTO clientes (razon_social, ruc, activo)
SELECT 'Cliente Demo HU-45', '20999999999', TRUE
WHERE NOT EXISTS (SELECT 1 FROM clientes WHERE activo = TRUE);

CREATE TEMP TABLE tmp_hu45_cliente AS
SELECT id FROM clientes WHERE activo = TRUE ORDER BY razon_social LIMIT 1;

-- Proyecto activo de prueba (idempotente por código)
INSERT INTO proyectos (
  codigo, nombre, cliente_id, sede_minera_id, tipo_servicio,
  fecha_inicio, fecha_fin, estado, puntos_totales_monitoreo
)
SELECT
  'HU45-DEMO-001',
  'Monitoreo Demo HU-45 — Impacto y reemplazo',
  c.id,
  s.id,
  'Monitoreo ambiental',
  (CURRENT_DATE - INTERVAL '15 days')::date,
  (CURRENT_DATE + INTERVAL '90 days')::date,
  'activo'::estado_proyecto,
  36::smallint
FROM tmp_hu45_cliente c
CROSS JOIN tmp_hu45_sede s
ON CONFLICT (codigo) DO UPDATE SET
  estado = 'activo',
  sede_minera_id = EXCLUDED.sede_minera_id,
  fecha_inicio = EXCLUDED.fecha_inicio,
  fecha_fin = EXCLUDED.fecha_fin,
  puntos_totales_monitoreo = EXCLUDED.puntos_totales_monitoreo,
  updated_at = NOW();

CREATE TEMP TABLE tmp_hu45_proyecto AS
SELECT id, sede_minera_id, fecha_inicio, fecha_fin
FROM proyectos
WHERE codigo = 'HU45-DEMO-001';

-- Monitorista afectada en el proyecto (mix de 4 para ver impacto al quitar 1)
INSERT INTO proyecto_personal (proyecto_id, personal_id, rol_en_proyecto, fecha_asignacion)
SELECT pr.id, j.id, 'Monitorista de campo', pr.fecha_inicio
FROM tmp_hu45_proyecto pr
CROSS JOIN tmp_hu45_jocelyn j
WHERE NOT EXISTS (
  SELECT 1 FROM proyecto_personal pp
  WHERE pp.proyecto_id = pr.id AND pp.personal_id = j.id AND pp.fecha_desasignacion IS NULL
);

INSERT INTO proyecto_personal (proyecto_id, personal_id, rol_en_proyecto, fecha_asignacion)
SELECT pr.id, p.id, 'Monitorista de campo', pr.fecha_inicio
FROM tmp_hu45_proyecto pr
JOIN (
  SELECT id FROM personal
  WHERE activo = TRUE
    AND id NOT IN (SELECT id FROM tmp_hu45_jocelyn)
    AND disponibilidad IN ('disponible', 'asignado', 'gabinete')
  ORDER BY apellidos, nombres
  LIMIT 3
) p ON TRUE
WHERE NOT EXISTS (
  SELECT 1 FROM proyecto_personal pp
  WHERE pp.proyecto_id = pr.id AND pp.personal_id = p.id AND pp.fecha_desasignacion IS NULL
);

-- Metas de monitoreo: 12 pts asignados → 24 pendientes de 36
DELETE FROM proyecto_metas_monitoreo
WHERE proyecto_id = (SELECT id FROM tmp_hu45_proyecto);

INSERT INTO proyecto_metas_monitoreo (proyecto_id, agente_id, puntos_requeridos, meta_puntos_por_dia)
SELECT pr.id, a.id, 12::smallint, 5.00
FROM tmp_hu45_proyecto pr
CROSS JOIN (
  SELECT id FROM agentes_monitoreo WHERE activo = TRUE ORDER BY nombre LIMIT 1
) a;

-- EMO vigente para JOCELYN
INSERT INTO emos (
  personal_id, fecha_emision, fecha_vencimiento,
  estado_aptitud, estado_emo, vigente, fuente_origen
)
SELECT j.id, CURRENT_DATE - 120, CURRENT_DATE + 300,
       'apto'::estado_aptitud, 'vigente'::estado_emo, TRUE, 'manual'::fuente_emo
FROM tmp_hu45_jocelyn j
WHERE NOT EXISTS (
  SELECT 1 FROM emos e
  WHERE e.personal_id = j.id AND e.vigente = TRUE
    AND e.fecha_vencimiento >= CURRENT_DATE
);

-- Candidatos a reemplazo: priorizar reserva HU10REP05-06; luego otros sin proyecto activo
CREATE TEMP TABLE tmp_hu45_candidatos AS
SELECT id, nombres, apellidos
FROM (
  SELECT p.id, p.nombres, p.apellidos, 0 AS orden
  FROM personal p
  WHERE p.activo = TRUE
    AND p.dni IN ('HU10REP05', 'HU10REP06')
    AND p.id NOT IN (SELECT id FROM tmp_hu45_jocelyn)
  UNION ALL
  SELECT p.id, p.nombres, p.apellidos, 1 AS orden
  FROM personal p
  WHERE p.activo = TRUE
    AND p.id NOT IN (SELECT id FROM tmp_hu45_jocelyn)
    AND p.dni NOT LIKE 'HU10REP%'
    AND p.disponibilidad IN ('disponible', 'asignado', 'gabinete')
    AND NOT EXISTS (
      SELECT 1
      FROM proyecto_personal pp
      JOIN proyectos px ON px.id = pp.proyecto_id
      WHERE pp.personal_id = p.id
        AND pp.fecha_desasignacion IS NULL
        AND px.estado = 'activo'
        AND px.id <> (SELECT id FROM tmp_hu45_proyecto)
        AND px.fecha_inicio <= (SELECT fecha_fin FROM tmp_hu45_proyecto)
        AND px.fecha_fin >= (SELECT fecha_inicio FROM tmp_hu45_proyecto)
    )
) candidatos_union
ORDER BY orden, apellidos, nombres
LIMIT 5;

-- EMO + habilitaciones completas para candidatos (misma sede del proyecto)
INSERT INTO emos (
  personal_id, fecha_emision, fecha_vencimiento,
  estado_aptitud, estado_emo, vigente, fuente_origen
)
SELECT c.id, CURRENT_DATE - 90, CURRENT_DATE + 400,
       'apto'::estado_aptitud, 'vigente'::estado_emo, TRUE, 'manual'::fuente_emo
FROM tmp_hu45_candidatos c
WHERE NOT EXISTS (
  SELECT 1 FROM emos e
  WHERE e.personal_id = c.id AND e.vigente = TRUE
    AND e.fecha_vencimiento >= CURRENT_DATE
    AND e.estado_aptitud IN ('apto', 'apto_con_restricciones')
);

INSERT INTO personal_habilitaciones (
  personal_id, tipo_habilitacion_id, fecha_emision, fecha_vencimiento, vigente,
  archivo_pdf_url, archivo_pdf_nombre
)
SELECT c.id, th.id, CURRENT_DATE - 60, CURRENT_DATE + 300, TRUE,
       '/uploads/habilitaciones/hu45-demo.pdf', 'hu45-demo.pdf'
FROM tmp_hu45_candidatos c
CROSS JOIN tmp_hu45_proyecto pr
JOIN tipos_habilitacion th ON th.sede_minera_id = pr.sede_minera_id
  AND th.activo = TRUE
  AND th.obligatorio = TRUE
WHERE NOT EXISTS (
  SELECT 1 FROM personal_habilitaciones ph
  WHERE ph.personal_id = c.id
    AND ph.tipo_habilitacion_id = th.id
    AND ph.vigente = TRUE
);

-- Habilitaciones JOCELYN en sede del proyecto (consulta HU-08)
INSERT INTO personal_habilitaciones (
  personal_id, tipo_habilitacion_id, fecha_emision, fecha_vencimiento, vigente,
  archivo_pdf_url, archivo_pdf_nombre
)
SELECT j.id, th.id, CURRENT_DATE - 60, CURRENT_DATE + 300, TRUE,
       '/uploads/habilitaciones/hu45-jocelyn.pdf', 'hu45-jocelyn.pdf'
FROM tmp_hu45_jocelyn j
CROSS JOIN tmp_hu45_proyecto pr
JOIN tipos_habilitacion th ON th.sede_minera_id = pr.sede_minera_id
  AND th.activo = TRUE
  AND th.obligatorio = TRUE
WHERE NOT EXISTS (
  SELECT 1 FROM personal_habilitaciones ph
  WHERE ph.personal_id = j.id AND ph.tipo_habilitacion_id = th.id AND ph.vigente = TRUE
);

-- Verificación
SELECT 'JOCELYN' AS ref, j.nombres, j.apellidos, p.codigo, p.nombre, p.estado,
       (SELECT COUNT(*)::int FROM proyecto_personal pp
        WHERE pp.proyecto_id = p.id AND pp.fecha_desasignacion IS NULL) AS monitoristas_en_mix,
       p.puntos_totales_monitoreo,
       (SELECT COALESCE(SUM(m.puntos_requeridos), 0)::int FROM proyecto_metas_monitoreo m WHERE m.proyecto_id = p.id) AS puntos_en_metas
FROM tmp_hu45_jocelyn j
JOIN proyecto_personal pp ON pp.personal_id = j.id AND pp.fecha_desasignacion IS NULL
JOIN proyectos p ON p.id = pp.proyecto_id AND p.codigo = 'HU45-DEMO-001';

SELECT 'CANDIDATOS_REEMPLAZO' AS ref, c.nombres, c.apellidos,
       EXISTS (
         SELECT 1 FROM emos e WHERE e.personal_id = c.id AND e.vigente = TRUE
           AND e.fecha_vencimiento >= CURRENT_DATE
       ) AS tiene_emo_vigente
FROM tmp_hu45_candidatos c;
