-- ============================================================
-- Script: Agregar 3 monitoristas predefinidos al proyecto
-- "Compañía Mario Tokens S.A.C" (o el que corresponda).
--
-- Uso:  psql -U <user> -d <db> -f agregar-monitoristas-mario-tokens.sql
--       o ejecutar desde pgAdmin / DBeaver.
--
-- Qué hace:
--  1. Busca el proyecto cuyo nombre contiene "Mario Tokens"
--  2. Inserta (o reutiliza) los 3 monitoristas en "personal"
--  3. Los vincula al proyecto con rol "monitorista"
-- ============================================================

BEGIN;

-- 1. Insertar personal (si no existe por DNI)
INSERT INTO personal (dni, nombres, apellidos, nombres_completos, cargo, activo)
VALUES
  ('MON-IC-001', 'Israel', 'Curipuri', 'Curipuri, Israel', 'Monitorista', true),
  ('MON-JR-002', 'Jim', 'Rodriguez', 'Rodriguez, Jim', 'Monitorista', true),
  ('MON-VP-003', 'Vladimir', 'Puma', 'Puma, Vladimir', 'Monitorista', true)
ON CONFLICT (dni) DO UPDATE SET
  nombres = EXCLUDED.nombres,
  apellidos = EXCLUDED.apellidos,
  nombres_completos = EXCLUDED.nombres_completos,
  cargo = EXCLUDED.cargo,
  activo = true;

-- 2. Vincular al proyecto "Mario Tokens" como monitoristas
-- (solo si no están ya asignados al mismo proyecto con ese rol)
INSERT INTO proyecto_personal (proyecto_id, personal_id, rol_en_proyecto, fecha_asignacion)
SELECT
  p.id,
  per.id,
  'monitorista',
  CURRENT_DATE
FROM proyectos p
CROSS JOIN personal per
WHERE p.nombre ILIKE '%Mario Tokens%'
  AND per.dni IN ('MON-IC-001', 'MON-JR-002', 'MON-VP-003')
  AND NOT EXISTS (
    SELECT 1 FROM proyecto_personal pp
    WHERE pp.proyecto_id = p.id
      AND pp.personal_id = per.id
      AND pp.fecha_desasignacion IS NULL
  );

COMMIT;

-- Verificar:
SELECT pp.id, p.nombre AS proyecto, per.nombres, per.apellidos, pp.rol_en_proyecto
FROM proyecto_personal pp
JOIN proyectos p ON p.id = pp.proyecto_id
JOIN personal per ON per.id = pp.personal_id
WHERE p.nombre ILIKE '%Mario Tokens%'
  AND pp.rol_en_proyecto = 'monitorista'
  AND pp.fecha_desasignacion IS NULL;
