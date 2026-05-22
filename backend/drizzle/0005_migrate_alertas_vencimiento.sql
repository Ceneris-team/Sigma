-- Migración: alertas_vencimiento esquema HU-05 (entidad_id, tipo_entidad, leida, ...)
-- Idempotente: detecta esquema viejo (equipo_id) o tabla ausente

DO $do$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type WHERE typname = 'tipo_alerta_vencimiento'
  ) THEN
    CREATE TYPE tipo_alerta_vencimiento AS ENUM ('30_dias', '15_dias', 'vencida');
  END IF;
END $do$;
--> statement-breakpoint
ALTER TYPE tipo_alerta_vencimiento ADD VALUE IF NOT EXISTS 'por_vencer';
--> statement-breakpoint
DO $do$
BEGIN
  -- Ya migrado
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'alertas_vencimiento' AND column_name = 'entidad_id'
  ) THEN
    RETURN;
  END IF;

  -- Esquema legacy (equipo_id, tipo, fecha_alerta, enviada)
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'alertas_vencimiento'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'alertas_vencimiento' AND column_name = 'equipo_id'
  ) THEN
    CREATE TABLE alertas_vencimiento_new (
      id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tipo_entidad    VARCHAR(30) NOT NULL
        CHECK (tipo_entidad IN ('equipo_calibracion', 'personal_emo', 'personal_habilitacion')),
      entidad_id      UUID NOT NULL,
      tipo_alerta     tipo_alerta_vencimiento NOT NULL,
      enviada_en      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      email_destino   VARCHAR(150) NOT NULL DEFAULT '',
      leida           BOOLEAN NOT NULL DEFAULT FALSE,
      leida_en        TIMESTAMPTZ
    );

    INSERT INTO alertas_vencimiento_new (
      tipo_entidad, entidad_id, tipo_alerta, enviada_en, email_destino, leida, leida_en
    )
    SELECT
      'equipo_calibracion',
      equipo_id,
      tipo::text::tipo_alerta_vencimiento,
      COALESCE(created_at, (fecha_alerta::timestamp AT TIME ZONE 'UTC')),
      '',
      COALESCE(enviada, false),
      NULL
    FROM alertas_vencimiento;

    DROP TABLE alertas_vencimiento;
    ALTER TABLE alertas_vencimiento_new RENAME TO alertas_vencimiento;

  ELSIF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'alertas_vencimiento'
  ) THEN
    CREATE TABLE alertas_vencimiento (
      id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tipo_entidad    VARCHAR(30) NOT NULL
        CHECK (tipo_entidad IN ('equipo_calibracion', 'personal_emo', 'personal_habilitacion')),
      entidad_id      UUID NOT NULL,
      tipo_alerta     tipo_alerta_vencimiento NOT NULL,
      enviada_en      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      email_destino   VARCHAR(150) NOT NULL,
      leida           BOOLEAN NOT NULL DEFAULT FALSE,
      leida_en        TIMESTAMPTZ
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
