-- Reasigna proyectos vigentes a una de las 8 sedes del catálogo San Martín (aleatorio)
-- Evita errores al editar bloques cuando el proyecto apunta a una sede inactiva/demo.
-- SS-33: la sede se elige al azar, así que no debe repetirse sobre una base que
-- ya avanzó. Si el registro tiene migraciones posteriores, no hace nada.

DO $$
BEGIN
  IF to_regclass('_manual_migrations') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1
      FROM _manual_migrations
      WHERE filename COLLATE "C" > '0025b_reasignar_sedes_proyectos_activos.sql'
    ) THEN
      RAISE NOTICE '0025b omitida: la base ya tiene migraciones posteriores';
      RETURN;
    END IF;
  END IF;

  UPDATE proyectos p
  SET
    sede_minera_id = cat.id,
    updated_at = now()
  FROM (
    SELECT
      pr.id AS proyecto_id,
      (
        SELECT s.id
        FROM sedes_mineras s
        WHERE s.activa = TRUE
          AND upper(s.nombre) IN (
            'ATOCONGO',
            'PUCARA',
            'TARMA',
            'TEMBLADERA',
            'CRDC',
            'SHOUGANG',
            'SEDE CENTRAL',
            'LA TAPADA'
          )
        ORDER BY random()
        LIMIT 1
      ) AS id
    FROM proyectos pr
    WHERE pr.estado IN ('en_planificacion', 'activo', 'reprogramado')
  ) cat
  WHERE p.id = cat.proyecto_id
    AND cat.id IS NOT NULL;
END$$;
