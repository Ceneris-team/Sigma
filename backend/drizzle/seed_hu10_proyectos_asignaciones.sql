-- =============================================================================
-- HU-10 — Datos demo (solo INSERT / ON CONFLICT)
--
-- Personal nuevo:
--   HU10REP01-04  → asignados a proyectos (mix operativo)
--   HU10REP05-06  → disponible, sin proyecto (reserva imprevistos / reemplazo)
--   HU10ASG01-09  → asignado en HU10-PROY-001 / 002 / 003
--
-- Ejecutar el archivo completo en pgAdmin (una sola vez o re-ejecutar).
-- =============================================================================

-- Cliente demo
INSERT INTO clientes (razon_social, ruc, activo)
VALUES ('Cliente Demo HU-10', '20888888888', TRUE)
ON CONFLICT (ruc) DO NOTHING;

-- Proyectos (usa primer cliente activo y primera sede activa)
INSERT INTO proyectos (
  codigo, nombre, cliente_id, sede_minera_id, tipo_servicio,
  fecha_inicio, fecha_fin, estado, puntos_totales_monitoreo
)
SELECT v.codigo, v.nombre, c.id, s.id, 'Monitoreo ambiental',
       (CURRENT_DATE - 10), (CURRENT_DATE + 120), 'activo'::estado_proyecto, v.puntos::smallint
FROM (SELECT id FROM clientes WHERE ruc = '20888888888' LIMIT 1) c
CROSS JOIN (SELECT id FROM sedes_mineras WHERE activa = TRUE ORDER BY nombre LIMIT 1) s
CROSS JOIN (
  VALUES
    ('HU10-PROY-001', 'Monitoreo Ambiental Norte — HU-10', 40),
    ('HU10-PROY-002', 'Control de Calidad Sur — HU-10', 28),
    ('HU10-PROY-003', 'Verificación de Campo Q2 — HU-10', 32)
) AS v(codigo, nombre, puntos)
ON CONFLICT (codigo) DO UPDATE SET
  estado = 'activo',
  fecha_inicio = EXCLUDED.fecha_inicio,
  fecha_fin = EXCLUDED.fecha_fin,
  updated_at = NOW();

-- Habilitaciones mínimas en sede (si no existen)
INSERT INTO tipos_habilitacion (sede_minera_id, nombre, descripcion, dias_validez, obligatorio, activo)
SELECT s.id, v.nombre, v.descripcion, 365, TRUE, TRUE
FROM sedes_mineras s
CROSS JOIN (
  VALUES
    ('SCTR', 'Seguro complementario'),
    ('Inducción SOMA', 'Inducción SOMA'),
    ('Anexo 4 - Certificado de Aptitud', 'Certificado médico')
) AS v(nombre, descripcion)
WHERE s.activa = TRUE
ON CONFLICT (sede_minera_id, nombre) DO NOTHING;

-- Pool reemplazo (parte se asigna más abajo; REP05-06 quedan sin proyecto)
INSERT INTO personal (dni, nombres, apellidos, cargo, sede_id, disponibilidad, activo)
SELECT v.dni, v.nombres, v.apellidos, 'Monitorista de campo', s.id, 'disponible', TRUE
FROM (SELECT id FROM sedes_mineras WHERE activa = TRUE ORDER BY nombre LIMIT 1) s
CROSS JOIN (
  VALUES
    ('HU10REP01', 'Ana',   'Vega Demo HU10'),
    ('HU10REP02', 'Luis',  'Ríos Demo HU10'),
    ('HU10REP03', 'María', 'Paz Demo HU10'),
    ('HU10REP04', 'Pedro', 'León Demo HU10'),
    ('HU10REP05', 'Rosa',  'Melo Demo HU10'),
    ('HU10REP06', 'Diego', 'Soto Demo HU10')
) AS v(dni, nombres, apellidos)
ON CONFLICT (dni) DO UPDATE SET
  disponibilidad = 'disponible',
  activo = TRUE,
  sede_id = EXCLUDED.sede_id,
  updated_at = NOW();

-- Monitoristas en proyecto
INSERT INTO personal (dni, nombres, apellidos, cargo, sede_id, disponibilidad, activo)
SELECT v.dni, v.nombres, v.apellidos, 'Monitorista de campo', s.id, 'asignado', TRUE
FROM (SELECT id FROM sedes_mineras WHERE activa = TRUE ORDER BY nombre LIMIT 1) s
CROSS JOIN (
  VALUES
    ('HU10ASG01', 'Carlos', 'Norte Demo HU10'),
    ('HU10ASG02', 'Elena',  'Norte Demo HU10'),
    ('HU10ASG03', 'Jorge',  'Norte Demo HU10'),
    ('HU10ASG04', 'Lucía',  'Sur Demo HU10'),
    ('HU10ASG05', 'Miguel', 'Sur Demo HU10'),
    ('HU10ASG06', 'Nora',   'Sur Demo HU10'),
    ('HU10ASG07', 'Óscar',  'Campo Demo HU10'),
    ('HU10ASG08', 'Paula',  'Campo Demo HU10'),
    ('HU10ASG09', 'Raúl',   'Campo Demo HU10')
) AS v(dni, nombres, apellidos)
ON CONFLICT (dni) DO UPDATE SET
  disponibilidad = 'asignado',
  activo = TRUE,
  sede_id = EXCLUDED.sede_id,
  updated_at = NOW();

-- Asignación a proyectos (3 por proyecto)
INSERT INTO proyecto_personal (proyecto_id, personal_id, rol_en_proyecto, fecha_asignacion)
SELECT pr.id, p.id, 'Monitorista de campo', pr.fecha_inicio
FROM personal p
JOIN proyectos pr ON pr.codigo = CASE p.dni
  WHEN 'HU10ASG01' THEN 'HU10-PROY-001'
  WHEN 'HU10ASG02' THEN 'HU10-PROY-001'
  WHEN 'HU10ASG03' THEN 'HU10-PROY-001'
  WHEN 'HU10ASG04' THEN 'HU10-PROY-002'
  WHEN 'HU10ASG05' THEN 'HU10-PROY-002'
  WHEN 'HU10ASG06' THEN 'HU10-PROY-002'
  WHEN 'HU10ASG07' THEN 'HU10-PROY-003'
  WHEN 'HU10ASG08' THEN 'HU10-PROY-003'
  WHEN 'HU10ASG09' THEN 'HU10-PROY-003'
END
WHERE p.dni IN (
  'HU10ASG01','HU10ASG02','HU10ASG03',
  'HU10ASG04','HU10ASG05','HU10ASG06',
  'HU10ASG07','HU10ASG08','HU10ASG09'
)
AND NOT EXISTS (
  SELECT 1 FROM proyecto_personal pp
  WHERE pp.proyecto_id = pr.id
    AND pp.personal_id = p.id
    AND pp.fecha_desasignacion IS NULL
);

-- Reemplazos: asignar 4 al mix; REP05 y REP06 sin proyecto (imprevistos)
INSERT INTO proyecto_personal (proyecto_id, personal_id, rol_en_proyecto, fecha_asignacion)
SELECT pr.id, p.id, 'Monitorista de campo', pr.fecha_inicio
FROM personal p
JOIN proyectos pr ON pr.codigo = CASE p.dni
  WHEN 'HU10REP01' THEN 'HU10-PROY-001'
  WHEN 'HU10REP02' THEN 'HU10-PROY-001'
  WHEN 'HU10REP03' THEN 'HU10-PROY-002'
  WHEN 'HU10REP04' THEN 'HU10-PROY-003'
END
WHERE p.dni IN ('HU10REP01', 'HU10REP02', 'HU10REP03', 'HU10REP04')
AND NOT EXISTS (
  SELECT 1 FROM proyecto_personal pp
  WHERE pp.proyecto_id = pr.id
    AND pp.personal_id = p.id
    AND pp.fecha_desasignacion IS NULL
);

UPDATE personal
SET disponibilidad = 'asignado', updated_at = NOW()
WHERE dni IN ('HU10REP01', 'HU10REP02', 'HU10REP03', 'HU10REP04');

UPDATE personal
SET disponibilidad = 'disponible', updated_at = NOW()
WHERE dni IN ('HU10REP05', 'HU10REP06');

-- EMO vigente
INSERT INTO emos (
  personal_id, fecha_emision, fecha_vencimiento,
  estado_aptitud, estado_emo, vigente, fuente_origen
)
SELECT p.id, CURRENT_DATE - 90, CURRENT_DATE + 400,
       'apto', 'vigente', TRUE, 'manual'
FROM personal p
WHERE (p.dni LIKE 'HU10REP%' OR p.dni LIKE 'HU10ASG%')
AND NOT EXISTS (
  SELECT 1 FROM emos e
  WHERE e.personal_id = p.id
    AND e.vigente = TRUE
    AND e.fecha_vencimiento >= CURRENT_DATE
);

-- Habilitaciones (tipos obligatorios de la sede del personal)
INSERT INTO personal_habilitaciones (
  personal_id, tipo_habilitacion_id, fecha_emision, fecha_vencimiento, vigente,
  archivo_pdf_url, archivo_pdf_nombre
)
SELECT p.id, th.id, CURRENT_DATE - 60, CURRENT_DATE + 300, TRUE,
       '/uploads/habilitaciones/hu10-demo.pdf', 'hu10-demo.pdf'
FROM personal p
JOIN tipos_habilitacion th ON th.sede_minera_id = p.sede_id
  AND th.activo = TRUE
  AND th.obligatorio = TRUE
WHERE (p.dni LIKE 'HU10REP%' OR p.dni LIKE 'HU10ASG%')
AND NOT EXISTS (
  SELECT 1 FROM personal_habilitaciones ph
  WHERE ph.personal_id = p.id
    AND ph.tipo_habilitacion_id = th.id
    AND ph.vigente = TRUE
);

-- Verificación
SELECT p.dni, p.nombres, p.apellidos, p.disponibilidad,
       CASE WHEN pp.id IS NULL THEN 'reserva imprevistos' ELSE pr.codigo END AS nota
FROM personal p
LEFT JOIN proyecto_personal pp ON pp.personal_id = p.id AND pp.fecha_desasignacion IS NULL
LEFT JOIN proyectos pr ON pr.id = pp.proyecto_id
WHERE p.dni LIKE 'HU10REP%'
ORDER BY p.dni;

SELECT p.dni, p.nombres, pr.codigo AS proyecto
FROM personal p
JOIN proyecto_personal pp ON pp.personal_id = p.id AND pp.fecha_desasignacion IS NULL
JOIN proyectos pr ON pr.id = pp.proyecto_id
WHERE p.dni LIKE 'HU10ASG%'
ORDER BY pr.codigo, p.dni;
