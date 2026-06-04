-- =============================================================================
-- HU-45 — Pool de reemplazos aptos + monitorista afectado sin ausencias bloqueantes
--
-- Problema que resuelve:
--   • "No se encontraron candidatos aptos" → falta EMO vigente y/o habilitaciones
--     obligatorias en la sede del proyecto.
--   • "Ya existe ausencia (vacaciones/permiso…)" al elegir afectado → el rango de
--     fechas queda dentro de una ausencia ya registrada.
--
-- Ejecutar (desde backend/):
--   npm run db:seed:hu45              (proyecto HU45-DEMO-001 + Jocelyn)
--   npm run db:seed:hu45-candidatos   (este archivo)
--
-- Prueba en UI: /emergencias/ausencias/registro
--   Monitorista afectado: "Afectado Demo HU45" (DNI HU45AFEC01)
--   Fechas: hoy → hoy+2 (o cualquier rango sin solapar ausencias previas)
-- =============================================================================

-- ── 1. Tipos de habilitación obligatorios en todas las sedes activas ─────────
INSERT INTO tipos_habilitacion (sede_minera_id, nombre, descripcion, dias_validez, obligatorio, activo)
SELECT s.id, v.nombre, v.descripcion, v.dias_validez, TRUE, TRUE
FROM sedes_mineras s
CROSS JOIN (
  VALUES
    ('SCTR', 'Seguro Complementario de Trabajo de Riesgo', 365::smallint),
    ('Inducción SOMA', 'Inducción de seguridad y medio ambiente', 365::smallint),
    ('Anexo 4 - Certificado de Aptitud', 'Certificado médico ocupacional', 365::smallint)
) AS v(nombre, descripcion, dias_validez)
WHERE s.activa = TRUE
ON CONFLICT (sede_minera_id, nombre) DO NOTHING;

-- ── 2. Proyecto demo (por si no corrió seed_hu45) ───────────────────────────
INSERT INTO clientes (razon_social, ruc, activo)
SELECT 'Cliente Demo HU-45', '20999999999', TRUE
WHERE NOT EXISTS (SELECT 1 FROM clientes WHERE ruc = '20999999999');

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
  (CURRENT_DATE - 15)::date,
  (CURRENT_DATE + 90)::date,
  'activo'::estado_proyecto,
  36::smallint
FROM clientes c
CROSS JOIN (SELECT id FROM sedes_mineras WHERE activa = TRUE ORDER BY nombre LIMIT 1) s
WHERE c.ruc = '20999999999'
ON CONFLICT (codigo) DO UPDATE SET
  estado = 'activo',
  fecha_inicio = EXCLUDED.fecha_inicio,
  fecha_fin = EXCLUDED.fecha_fin,
  updated_at = NOW();

DROP TABLE IF EXISTS tmp_hu45_pr;
CREATE TEMP TABLE tmp_hu45_pr AS
SELECT id, sede_minera_id, fecha_inicio, fecha_fin, nombre
FROM proyectos WHERE codigo = 'HU45-DEMO-001';

-- Metas mínimas (impacto operativo)
INSERT INTO proyecto_metas_monitoreo (proyecto_id, agente_id, puntos_requeridos, meta_puntos_por_dia)
SELECT pr.id, a.id, 12::smallint, 5.00
FROM tmp_hu45_pr pr
CROSS JOIN (SELECT id FROM agentes_monitoreo WHERE activo = TRUE ORDER BY nombre LIMIT 1) a
WHERE NOT EXISTS (
  SELECT 1 FROM proyecto_metas_monitoreo m WHERE m.proyecto_id = pr.id
);

-- ── 3. Monitorista AFECTADO de prueba (sin ausencias en el rango típico) ─────
INSERT INTO personal (dni, nombres, apellidos, cargo, sede_id, disponibilidad, activo)
SELECT
  'HU45AFEC01',
  'Monitorista',
  'Afectado Demo HU45',
  'Monitorista de campo',
  pr.sede_minera_id,
  'asignado',
  TRUE
FROM tmp_hu45_pr pr
ON CONFLICT (dni) DO UPDATE SET
  activo = TRUE,
  sede_id = EXCLUDED.sede_id,
  disponibilidad = 'asignado',
  updated_at = NOW();

-- Sin ausencias aprobadas que bloqueen prueba (hoy ± 60 días)
DELETE FROM ausencias a
USING personal p
WHERE a.personal_id = p.id
  AND p.dni = 'HU45AFEC01'
  AND a.estado <> 'rechazada'
  AND a.fecha_fin >= (CURRENT_DATE - 60)
  AND a.fecha_inicio <= (CURRENT_DATE + 60);

INSERT INTO proyecto_personal (proyecto_id, personal_id, rol_en_proyecto, fecha_asignacion)
SELECT pr.id, p.id, 'Monitorista de campo', pr.fecha_inicio
FROM tmp_hu45_pr pr
JOIN personal p ON p.dni = 'HU45AFEC01'
WHERE NOT EXISTS (
  SELECT 1 FROM proyecto_personal pp
  WHERE pp.proyecto_id = pr.id AND pp.personal_id = p.id AND pp.fecha_desasignacion IS NULL
);

-- EMO + habilitaciones del afectado (sede del proyecto)
INSERT INTO emos (
  personal_id, fecha_emision, fecha_vencimiento,
  estado_aptitud, estado_emo, vigente, fuente_origen
)
SELECT p.id, CURRENT_DATE - 90, CURRENT_DATE + 400,
       'apto'::estado_aptitud, 'vigente'::estado_emo, TRUE, 'manual'::fuente_emo
FROM personal p
WHERE p.dni = 'HU45AFEC01'
  AND NOT EXISTS (
    SELECT 1 FROM emos e
    WHERE e.personal_id = p.id AND e.vigente = TRUE
      AND e.fecha_vencimiento >= CURRENT_DATE
      AND e.estado_aptitud IN ('apto', 'apto_con_restricciones')
  );

-- ── 4. Pool HU45REP01–08: disponibles, sin proyecto, aptos para reemplazo ───
INSERT INTO personal (dni, nombres, apellidos, cargo, sede_id, disponibilidad, activo)
SELECT v.dni, v.nombres, v.apellidos, 'Monitorista de campo', pr.sede_minera_id, 'disponible', TRUE
FROM tmp_hu45_pr pr
CROSS JOIN (
  VALUES
    ('HU45REP01', 'Carla',  'Reemplazo Demo HU45'),
    ('HU45REP02', 'Bruno',  'Reemplazo Demo HU45'),
    ('HU45REP03', 'Diana',  'Reemplazo Demo HU45'),
    ('HU45REP04', 'Eduardo','Reemplazo Demo HU45'),
    ('HU45REP05', 'Fabiola','Reemplazo Demo HU45'),
    ('HU45REP06', 'Gustavo','Reemplazo Demo HU45'),
    ('HU45REP07', 'Helena', 'Reemplazo Demo HU45'),
    ('HU45REP08', 'Iván',   'Reemplazo Demo HU45')
) AS v(dni, nombres, apellidos)
ON CONFLICT (dni) DO UPDATE SET
  activo = TRUE,
  sede_id = EXCLUDED.sede_id,
  disponibilidad = 'disponible',
  updated_at = NOW();

-- Quitar asignaciones activas a OTROS proyectos (deben quedar libres)
UPDATE proyecto_personal pp
SET fecha_desasignacion = CURRENT_DATE, updated_at = NOW()
FROM personal p, tmp_hu45_pr pr
WHERE pp.personal_id = p.id
  AND p.dni LIKE 'HU45REP%'
  AND pp.fecha_desasignacion IS NULL
  AND pp.proyecto_id <> pr.id;

-- Sin ausencias que bloqueen en los próximos 120 días
DELETE FROM ausencias a
USING personal p
WHERE a.personal_id = p.id
  AND (p.dni LIKE 'HU45REP%' OR p.dni IN ('HU10REP05', 'HU10REP06'))
  AND a.estado IN ('aprobada', 'aprobado_lider', 'pendiente', 'pendiente_rrhh')
  AND a.fecha_fin >= CURRENT_DATE
  AND a.fecha_inicio <= (CURRENT_DATE + 120);

-- EMO vigente para todo el pool
INSERT INTO emos (
  personal_id, fecha_emision, fecha_vencimiento,
  estado_aptitud, estado_emo, vigente, fuente_origen
)
SELECT p.id, CURRENT_DATE - 60, CURRENT_DATE + 400,
       'apto'::estado_aptitud, 'vigente'::estado_emo, TRUE, 'manual'::fuente_emo
FROM personal p
WHERE (
    p.dni LIKE 'HU45REP%'
    OR p.dni IN ('HU10REP05', 'HU10REP06')
  )
  AND NOT EXISTS (
    SELECT 1 FROM emos e
    WHERE e.personal_id = p.id AND e.vigente = TRUE
      AND e.fecha_vencimiento >= CURRENT_DATE
      AND e.estado_aptitud IN ('apto', 'apto_con_restricciones')
  );

-- Habilitaciones obligatorias completas (misma sede que HU45-DEMO-001)
INSERT INTO personal_habilitaciones (
  personal_id, tipo_habilitacion_id, fecha_emision, fecha_vencimiento, vigente,
  archivo_pdf_url, archivo_pdf_nombre, estado
)
SELECT p.id, th.id, CURRENT_DATE - 30, CURRENT_DATE + 330, TRUE,
       '/uploads/habilitaciones/hu45-rep-demo.pdf', 'hu45-rep-demo.pdf', 'vigente'::estado_habilitacion
FROM personal p
CROSS JOIN tmp_hu45_pr pr
JOIN tipos_habilitacion th ON th.sede_minera_id = pr.sede_minera_id
  AND th.activo = TRUE AND th.obligatorio = TRUE
WHERE (p.dni LIKE 'HU45REP%' OR p.dni IN ('HU10REP05', 'HU10REP06', 'HU45AFEC01'))
  AND NOT EXISTS (
    SELECT 1 FROM personal_habilitaciones ph
    WHERE ph.personal_id = p.id AND ph.tipo_habilitacion_id = th.id AND ph.vigente = TRUE
  );

-- Mix del proyecto: afectado + 2 en campo (los REP quedan fuera para sugerirse)
INSERT INTO proyecto_personal (proyecto_id, personal_id, rol_en_proyecto, fecha_asignacion)
SELECT pr.id, p.id, 'Monitorista de campo', pr.fecha_inicio
FROM tmp_hu45_pr pr
JOIN personal p ON p.dni IN ('HU45AFEC01')
WHERE NOT EXISTS (
  SELECT 1 FROM proyecto_personal pp
  WHERE pp.proyecto_id = pr.id AND pp.personal_id = p.id AND pp.fecha_desasignacion IS NULL
);

-- Opcional: añadir 2 monitoristas más al mix (no candidatos a reemplazo del mismo proyecto)
INSERT INTO proyecto_personal (proyecto_id, personal_id, rol_en_proyecto, fecha_asignacion)
SELECT pr.id, p.id, 'Monitorista de campo', pr.fecha_inicio
FROM tmp_hu45_pr pr
JOIN personal p ON p.dni IN ('HU10ASG01', 'HU10ASG02')
WHERE p.activo = TRUE
  AND NOT EXISTS (
    SELECT 1 FROM proyecto_personal pp
    WHERE pp.proyecto_id = pr.id AND pp.personal_id = p.id AND pp.fecha_desasignacion IS NULL
  );

-- ── 5. Verificación ───────────────────────────────────────────────────────────
SELECT 'AFECTADO_PRUEBA' AS ref, p.dni, p.nombres, p.apellidos, p.disponibilidad,
       pr.codigo AS proyecto
FROM personal p
JOIN proyecto_personal pp ON pp.personal_id = p.id AND pp.fecha_desasignacion IS NULL
JOIN proyectos pr ON pr.id = pp.proyecto_id
WHERE p.dni = 'HU45AFEC01';

SELECT 'CANDIDATOS_REEMPLAZO' AS ref, p.dni, p.nombres, p.apellidos, p.disponibilidad,
       EXISTS (
         SELECT 1 FROM emos e WHERE e.personal_id = p.id AND e.vigente = TRUE
           AND e.fecha_vencimiento >= CURRENT_DATE
           AND e.estado_aptitud IN ('apto', 'apto_con_restricciones')
       ) AS emo_ok,
       (
         SELECT COUNT(*)::int FROM tipos_habilitacion th
         JOIN tmp_hu45_pr pr ON th.sede_minera_id = pr.sede_minera_id
         WHERE th.obligatorio AND th.activo
       ) AS tipos_oblig_sede,
       (
         SELECT COUNT(DISTINCT ph.tipo_habilitacion_id)::int
         FROM personal_habilitaciones ph
         JOIN tipos_habilitacion th ON th.id = ph.tipo_habilitacion_id
         JOIN tmp_hu45_pr pr ON th.sede_minera_id = pr.sede_minera_id
         WHERE ph.personal_id = p.id AND ph.vigente = TRUE AND th.obligatorio
       ) AS hab_oblig_cumplidas
FROM personal p
WHERE p.dni LIKE 'HU45REP%' OR p.dni IN ('HU10REP05', 'HU10REP06')
ORDER BY p.dni;

SELECT 'AUSENCIAS_BLOQUEANTES_POOL' AS ref, p.dni, a.tipo, a.estado,
       a.fecha_inicio, a.fecha_fin
FROM ausencias a
JOIN personal p ON p.id = a.personal_id
WHERE (p.dni LIKE 'HU45REP%' OR p.dni = 'HU45AFEC01')
  AND a.estado IN ('aprobada', 'aprobado_lider')
  AND a.fecha_fin >= CURRENT_DATE
ORDER BY p.dni, a.fecha_inicio;
