-- =============================================================================
-- 0005 — Sincronización post-actualización de BD (rama jorge / develop)
-- Idempotente: seguro si la BD ya fue actualizada manualmente
-- =============================================================================

-- ── 1. ubicacion_equipo: valores físicos (OFICINA, CAMPO, …) ─────────────────
DO $do$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'ubicacion_equipo' AND e.enumlabel = 'OFICINA'
  ) THEN
    RAISE NOTICE 'ubicacion_equipo: ya migrado';
  ELSIF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ubicacion_equipo') THEN
    ALTER TYPE ubicacion_equipo RENAME TO ubicacion_equipo_old;
    CREATE TYPE ubicacion_equipo AS ENUM (
      'OFICINA', 'LABORATORIO', 'ALMACEN', 'PLANTA', 'CAMPO', 'CLIENTE', 'REMOTO'
    );
    ALTER TABLE equipos ALTER COLUMN ubicacion DROP DEFAULT;
    ALTER TABLE equipos ALTER COLUMN ubicacion TYPE ubicacion_equipo USING (
      CASE ubicacion::text
        WHEN 'en_oficina' THEN 'OFICINA'
        WHEN 'asignado_proyecto' THEN 'CAMPO'
        WHEN 'en_mantenimiento' THEN 'PLANTA'
        WHEN 'extraviado' THEN 'ALMACEN'
        ELSE 'OFICINA'
      END::ubicacion_equipo
    );
    ALTER TABLE equipos ALTER COLUMN ubicacion SET DEFAULT 'OFICINA'::ubicacion_equipo;
    DROP TYPE ubicacion_equipo_old;
  END IF;
END $do$;
--> statement-breakpoint

-- ── 2. tipo_alerta_vencimiento: valor por_vencer (HU-05 calibración) ─────────
ALTER TYPE tipo_alerta_vencimiento ADD VALUE IF NOT EXISTS 'por_vencer';
--> statement-breakpoint

-- ── 3. alertas_vencimiento: esquema entidad_id / tipo_entidad / leida ─────────
DO $do$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'alertas_vencimiento' AND column_name = 'entidad_id'
  ) THEN
    RAISE NOTICE 'alertas_vencimiento: ya migrado';
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_type WHERE typname = 'tipo_alerta_vencimiento'
  ) THEN
    CREATE TYPE tipo_alerta_vencimiento AS ENUM ('30_dias', '15_dias', 'vencida');
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'alertas_vencimiento'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'alertas_vencimiento' AND column_name = 'equipo_id'
  ) THEN
    CREATE TABLE alertas_vencimiento_new (
      id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tipo_entidad  VARCHAR(30) NOT NULL
        CHECK (tipo_entidad IN ('equipo_calibracion', 'personal_emo', 'personal_habilitacion')),
      entidad_id    UUID NOT NULL,
      tipo_alerta   tipo_alerta_vencimiento NOT NULL,
      enviada_en    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      email_destino VARCHAR(150) NOT NULL DEFAULT '',
      leida         BOOLEAN NOT NULL DEFAULT FALSE,
      leida_en      TIMESTAMPTZ
    );

    INSERT INTO alertas_vencimiento_new (
      tipo_entidad, entidad_id, tipo_alerta, enviada_en, email_destino, leida
    )
    SELECT
      'equipo_calibracion',
      equipo_id,
      tipo::text::tipo_alerta_vencimiento,
      COALESCE(created_at, (fecha_alerta::timestamp AT TIME ZONE 'UTC')),
      '',
      COALESCE(enviada, false)
    FROM alertas_vencimiento;

    DROP TABLE alertas_vencimiento;
    ALTER TABLE alertas_vencimiento_new RENAME TO alertas_vencimiento;

  ELSIF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'alertas_vencimiento'
  ) THEN
    CREATE TABLE alertas_vencimiento (
      id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tipo_entidad  VARCHAR(30) NOT NULL
        CHECK (tipo_entidad IN ('equipo_calibracion', 'personal_emo', 'personal_habilitacion')),
      entidad_id    UUID NOT NULL,
      tipo_alerta   tipo_alerta_vencimiento NOT NULL,
      enviada_en    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      email_destino VARCHAR(150) NOT NULL,
      leida         BOOLEAN NOT NULL DEFAULT FALSE,
      leida_en      TIMESTAMPTZ
    );
  END IF;
END $do$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_alertas_no_leidas
  ON alertas_vencimiento (tipo_entidad, leida)
  WHERE leida = FALSE;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_alertas_entidad
  ON alertas_vencimiento (entidad_id, tipo_entidad);
