-- =============================================================================
-- HU-10 — Asignar parte del pool REP a proyectos (idempotente)
-- HU10REP01-04 → proyectos | HU10REP05-06 → disponible (imprevistos)
-- Ejecutar: npm run db:seed:hu10-reemplazos  (desde backend/)
-- =============================================================================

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
  AND pr.estado = 'activo'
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

SELECT p.dni, p.nombres, p.apellidos, p.disponibilidad,
       COALESCE(pr.codigo, '— reserva imprevistos —') AS proyecto
FROM personal p
LEFT JOIN proyecto_personal pp ON pp.personal_id = p.id AND pp.fecha_desasignacion IS NULL
LEFT JOIN proyectos pr ON pr.id = pp.proyecto_id
WHERE p.dni LIKE 'HU10REP%'
ORDER BY p.dni;
