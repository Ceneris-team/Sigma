-- =============================================================================
-- HU-45 — Escenarios de ausencias para probar interrupción y bloqueos
-- Ejecutar después de seed_hu45_candidatos_reemplazo.sql
-- npm run db:seed:hu45-ausencias  (o pegar en pgAdmin)
-- =============================================================================

-- Trabajadores de escenario (no son candidatos a reemplazo)
INSERT INTO personal (dni, nombres, apellidos, cargo, sede_id, disponibilidad, activo)
SELECT v.dni, v.nombres, v.apellidos, 'Monitorista de campo', s.id, v.disp, TRUE
FROM (SELECT id FROM sedes_mineras WHERE activa = TRUE ORDER BY nombre LIMIT 1) s
CROSS JOIN (
  VALUES
    ('HU45VAC01', 'Escenario', 'Vacaciones Aprobadas', 'vacaciones'::disponibilidad_personal),
    ('HU45PER01', 'Escenario', 'Permiso Pendiente',    'disponible'::disponibilidad_personal),
    ('HU45ENF01', 'Escenario', 'Enfermedad Aprobada',  'ausente'::disponibilidad_personal),
    ('HU45EMG01', 'Escenario', 'Emergencia Aprobada',  'ausente'::disponibilidad_personal)
) AS v(dni, nombres, apellidos, disp)
ON CONFLICT (dni) DO UPDATE SET
  disponibilidad = EXCLUDED.disponibilidad,
  activo = TRUE,
  updated_at = NOW();

-- Asignar al proyecto demo para que generen impacto al registrar ausencia
INSERT INTO proyecto_personal (proyecto_id, personal_id, rol_en_proyecto, fecha_asignacion)
SELECT pr.id, p.id, 'Monitorista de campo', pr.fecha_inicio
FROM proyectos pr
JOIN personal p ON p.dni IN ('HU45VAC01', 'HU45PER01', 'HU45ENF01', 'HU45EMG01')
WHERE pr.codigo = 'HU45-DEMO-001'
  AND NOT EXISTS (
    SELECT 1 FROM proyecto_personal pp
    WHERE pp.proyecto_id = pr.id AND pp.personal_id = p.id AND pp.fecha_desasignacion IS NULL
  );

-- Limpiar ausencias previas de estos DNIs (idempotente)
DELETE FROM ausencias a
USING personal p
WHERE a.personal_id = p.id
  AND p.dni IN ('HU45VAC01', 'HU45PER01', 'HU45ENF01', 'HU45EMG01');

-- Vacaciones aprobadas (bloquea reemplazo si solapa; conflicto si registras rango contenido)
INSERT INTO ausencias (
  personal_id, tipo, fecha_inicio, fecha_fin, estado, motivo, fuente, created_at, updated_at
)
SELECT p.id, 'vacaciones', CURRENT_DATE, CURRENT_DATE + 14,
       'aprobada', '[DEMO HU45] Vacaciones aprobadas — escenario bloqueo', 'manual', NOW(), NOW()
FROM personal p WHERE p.dni = 'HU45VAC01';

-- Permiso pendiente (advertencia en elegibles; no bloquea reemplazo hasta aprobar)
INSERT INTO ausencias (
  personal_id, tipo, fecha_inicio, fecha_fin, estado, motivo, fuente, created_at, updated_at
)
SELECT p.id, 'permiso', CURRENT_DATE + 1, CURRENT_DATE + 2,
       'pendiente', '[DEMO HU45] Permiso pendiente', 'manual', NOW(), NOW()
FROM personal p WHERE p.dni = 'HU45PER01';

-- Enfermedad aprobada (ausente; al intentar nueva interrupción contenida → error de solape)
INSERT INTO ausencias (
  personal_id, tipo, fecha_inicio, fecha_fin, estado, motivo, fuente,
  validado_lider_en, created_at, updated_at
)
SELECT p.id, 'enfermedad', CURRENT_DATE - 2, CURRENT_DATE + 10,
       'aprobada', '[DEMO HU45] Enfermedad aprobada', 'manual', NOW(), NOW(), NOW()
FROM personal p WHERE p.dni = 'HU45ENF01';

-- Emergencia aprobada
INSERT INTO ausencias (
  personal_id, tipo, fecha_inicio, fecha_fin, estado, motivo, fuente,
  validado_lider_en, created_at, updated_at
)
SELECT p.id, 'emergencia', CURRENT_DATE, CURRENT_DATE + 5,
       'aprobada', '[DEMO HU45] Emergencia aprobada', 'manual', NOW(), NOW(), NOW()
FROM personal p WHERE p.dni = 'HU45EMG01';

-- EMO mínimo para que aparezcan en listados
INSERT INTO emos (
  personal_id, fecha_emision, fecha_vencimiento,
  estado_aptitud, estado_emo, vigente, fuente_origen
)
SELECT p.id, CURRENT_DATE - 30, CURRENT_DATE + 300,
       'apto'::estado_aptitud, 'vigente'::estado_emo, TRUE, 'manual'::fuente_emo
FROM personal p
WHERE p.dni IN ('HU45VAC01', 'HU45PER01', 'HU45ENF01', 'HU45EMG01')
  AND NOT EXISTS (
    SELECT 1 FROM emos e WHERE e.personal_id = p.id AND e.vigente = TRUE
      AND e.fecha_vencimiento >= CURRENT_DATE
  );

SELECT p.dni, p.nombres, p.apellidos, p.disponibilidad,
       a.tipo, a.estado, a.fecha_inicio, a.fecha_fin, a.motivo
FROM personal p
LEFT JOIN ausencias a ON a.personal_id = p.id AND a.estado <> 'rechazada'
WHERE p.dni LIKE 'HU45%'
ORDER BY p.dni, a.fecha_inicio;
