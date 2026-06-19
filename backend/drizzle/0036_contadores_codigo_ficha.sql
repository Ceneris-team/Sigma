-- Generación automática y centralizada del código de evaluación de fichas de campo.
-- Contador atómico por (proyecto, agente, subtipo) — evita condiciones de carrera
-- al generar el correlativo sin reiniciarlo por año.
CREATE TABLE IF NOT EXISTS contadores_codigo_ficha (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proyecto_id uuid NOT NULL REFERENCES proyectos(id) ON DELETE CASCADE,
  agente_id uuid NOT NULL REFERENCES agentes_monitoreo(id) ON DELETE CASCADE,
  subtipo varchar(10) NOT NULL DEFAULT '',
  contador integer NOT NULL DEFAULT 0,
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT contadores_codigo_ficha_unq UNIQUE (proyecto_id, agente_id, subtipo)
);
