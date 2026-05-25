-- =============================================================================
-- 0006 — Migrar enum ubicacion_equipo a valores nuevos
--        y actualizar trigger fn_sync_ubicacion_equipo
-- Idempotente: seguro si ya fue ejecutado
-- =============================================================================

-- ── 1. Actualizar enum ubicacion_equipo (en_oficina → OFICINA, etc.) ──────────
DO $do$
BEGIN
  -- Caso: migración anterior falló a mitad y quedó ubicacion_equipo_old sin eliminar.
  -- El enum nuevo (OFICINA/CAMPO/...) ya existe; solo hay que castear el historial y limpiar.
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ubicacion_equipo_old') THEN
    RAISE NOTICE '0007: limpiando ubicacion_equipo_old residual...';
    ALTER TABLE equipos_historial_estado
      ALTER COLUMN ubicacion_anterior TYPE ubicacion_equipo
      USING ubicacion_anterior::text::ubicacion_equipo;
    ALTER TABLE equipos_historial_estado
      ALTER COLUMN ubicacion_nueva TYPE ubicacion_equipo
      USING ubicacion_nueva::text::ubicacion_equipo;
    DROP TYPE ubicacion_equipo_old;
    RETURN;
  END IF;

  -- Caso: ya migrado completamente (el enum ya tiene 'OFICINA').
  IF EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'ubicacion_equipo' AND e.enumlabel = 'OFICINA'
  ) THEN
    RAISE NOTICE '0007: ubicacion_equipo ya migrado, omitiendo.';
    RETURN;
  END IF;

  -- Caso: migración completa desde valores viejos.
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

  ALTER TABLE equipos_historial_estado
    ALTER COLUMN ubicacion_anterior TYPE ubicacion_equipo
    USING ubicacion_anterior::text::ubicacion_equipo;

  ALTER TABLE equipos_historial_estado
    ALTER COLUMN ubicacion_nueva TYPE ubicacion_equipo
    USING ubicacion_nueva::text::ubicacion_equipo;

  DROP TYPE ubicacion_equipo_old;
END $do$;
--> statement-breakpoint

-- ── 2. Actualizar trigger para usar nuevo valor del enum ──────────────────────
CREATE OR REPLACE FUNCTION fn_sync_ubicacion_equipo()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE equipos
  SET ubicacion            = 'CAMPO',
      proyecto_asignado_id = NEW.proyecto_id,
      updated_at           = NOW()
  WHERE id = NEW.equipo_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
