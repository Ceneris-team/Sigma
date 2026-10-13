-- "Análisis de datos" (Cerro Verde): justificación escrita por el ingeniero
-- para una hora concreta de una serie (equipo + gas), normalmente cuando esa
-- hora tuvo un pico o quedó fuera de límite: por qué se dio.
CREATE TABLE IF NOT EXISTS gas_justificaciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  programa_id uuid NOT NULL REFERENCES programas(id) ON DELETE CASCADE,
  equipo varchar(60) NOT NULL,
  gas varchar(20) NOT NULL,
  -- Inicio de la hora, wall-clock del detector (igual que gas_lecturas.fecha_local).
  hora timestamp NOT NULL,
  texto text NOT NULL,
  creado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (programa_id, equipo, gas, hora)
);
