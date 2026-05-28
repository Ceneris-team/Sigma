-- =============================================================================
-- Migrar enum ubicacion_equipo + trigger fn_sync_ubicacion_equipo
-- Idempotente. Si equipos_historial_estado usa esquema legacy (campo_modificado),
-- no altera columnas ubicacion_anterior/nueva.
-- =============================================================================

DO $do$
DECLARE
  historial_tiene_ubicacion boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'equipos_historial_estado'
      AND column_name = 'ubicacion_anterior'
  ) INTO historial_tiene_ubicacion;

  -- Residuo: enum viejo renombrado pero historial sin columnas de ubicación
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ubicacion_equipo_old') THEN
    RAISE NOTICE '0007: limpiando ubicacion_equipo_old residual...';
    IF historial_tiene_ubicacion THEN
      ALTER TABLE equipos_historial_estado
        ALTER COLUMN ubicacion_anterior TYPE ubicacion_equipo
        USING ubicacion_anterior::text::ubicacion_equipo;
      ALTER TABLE equipos_historial_estado
        ALTER COLUMN ubicacion_nueva TYPE ubicacion_equipo
        USING ubicacion_nueva::text::ubicacion_equipo;
    ELSE
      RAISE NOTICE '0007: historial sin ubicacion_anterior/nueva — se omite alter de historial.';
    END IF;
    DROP TYPE IF EXISTS ubicacion_equipo_old;
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'ubicacion_equipo' AND e.enumlabel = 'OFICINA'
  ) THEN
    RAISE NOTICE '0007: ubicacion_equipo ya migrado, omitiendo.';
    RETURN;
  END IF;

  ALTER TYPE ubicacion_equipo RENAME TO ubicacion_equipo_old;

  CREATE TYPE ubicacion_equipo AS ENUM (
    'OFICINA', 'LABORATORIO', 'ALMACEN', 'PLANTA', 'CAMPO', 'CLIENTE', 'REMOTO'
  );

  ALTER TABLE equipos ALTER COLUMN ubicacion DROP DEFAULT;
  ALTER TABLE equipos ALTER COLUMN ubicacion TYPE ubicacion_equipo USING (
    CASE ubicacion::text
      WHEN 'en_oficina'        THEN 'OFICINA'
      WHEN 'asignado_proyecto' THEN 'CAMPO'
      WHEN 'en_mantenimiento'  THEN 'PLANTA'
      WHEN 'extraviado'        THEN 'ALMACEN'
      ELSE 'OFICINA'
    END::ubicacion_equipo
  );
  ALTER TABLE equipos ALTER COLUMN ubicacion SET DEFAULT 'OFICINA'::ubicacion_equipo;

  IF historial_tiene_ubicacion THEN
    ALTER TABLE equipos_historial_estado
      ALTER COLUMN ubicacion_anterior TYPE ubicacion_equipo
      USING ubicacion_anterior::text::ubicacion_equipo;
    ALTER TABLE equipos_historial_estado
      ALTER COLUMN ubicacion_nueva TYPE ubicacion_equipo
      USING ubicacion_nueva::text::ubicacion_equipo;
  END IF;

  DROP TYPE ubicacion_equipo_old;
END $do$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION fn_sync_ubicacion_equipo()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE equipos
  SET ubicacion            = 'CAMPO'::ubicacion_equipo,
      proyecto_asignado_id = NEW.proyecto_id,
      updated_at           = NOW()
  WHERE id = NEW.equipo_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
