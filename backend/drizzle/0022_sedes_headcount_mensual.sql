-- Sedes: headcount base + configuración mensual (import Excel)

ALTER TABLE sedes_mineras
  ADD COLUMN IF NOT EXISTS headcount integer NOT NULL DEFAULT 0;

ALTER TABLE sedes_mineras
  ADD CONSTRAINT sedes_mineras_headcount_check CHECK (headcount >= 0);

CREATE TABLE IF NOT EXISTS sedes_config_mensual (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sede_minera_id  uuid NOT NULL REFERENCES sedes_mineras(id) ON DELETE CASCADE,
  anio_mes        char(7) NOT NULL,
  headcount       integer NOT NULL DEFAULT 0,
  dias_traslado   smallint NOT NULL DEFAULT 0,
  dias_induccion  smallint NOT NULL DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sedes_config_mensual_anio_mes_check CHECK (anio_mes ~ '^\d{4}-\d{2}$'),
  CONSTRAINT sedes_config_mensual_headcount_check CHECK (headcount >= 0),
  CONSTRAINT sedes_config_mensual_dias_traslado_check CHECK (dias_traslado >= 0),
  CONSTRAINT sedes_config_mensual_dias_induccion_check CHECK (dias_induccion >= 0),
  CONSTRAINT sedes_config_mensual_sede_mes_key UNIQUE (sede_minera_id, anio_mes)
);

CREATE INDEX IF NOT EXISTS idx_sedes_config_mensual_mes
  ON sedes_config_mensual (anio_mes);
