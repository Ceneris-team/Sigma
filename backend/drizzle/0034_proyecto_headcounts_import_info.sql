-- Historial de archivos Excel importados al headcount de cada proyecto

CREATE TABLE IF NOT EXISTS proyecto_headcount_importaciones (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proyecto_id        uuid NOT NULL REFERENCES proyectos(id) ON DELETE CASCADE,
  archivo_url        varchar(500) NOT NULL,
  nombre_original    varchar(255) NOT NULL,
  usuario_id         uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  total_filas        integer NOT NULL,
  creados            integer NOT NULL,
  actualizados       integer NOT NULL,
  omitidos           integer NOT NULL,
  created_at         timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_proyecto_hc_importaciones_proyecto
  ON proyecto_headcount_importaciones(proyecto_id, created_at DESC);

-- Referencia opcional desde cada registro de headcount a la importación que lo creó/actualizó por última vez
ALTER TABLE proyecto_headcounts
  ADD COLUMN IF NOT EXISTS importacion_id uuid REFERENCES proyecto_headcount_importaciones(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_proyecto_headcounts_importacion
  ON proyecto_headcounts(importacion_id);
