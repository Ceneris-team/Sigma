-- HU-05: evidencia binaria separada de las consultas de lecturas.
-- No se reconstruyen originales de importaciones históricas.
CREATE TABLE IF NOT EXISTS gas_archivos_originales (
  id uuid PRIMARY KEY,
  importacion_id uuid UNIQUE REFERENCES gas_importaciones(id) ON DELETE SET NULL,
  programa_id uuid NOT NULL REFERENCES programas(id) ON DELETE CASCADE,
  nombre_archivo text NOT NULL,
  tipo_mime varchar(100) NOT NULL,
  contenido bytea NOT NULL,
  sha256 char(64) NOT NULL,
  tamano_bytes integer NOT NULL,
  creado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gas_original_tamano_check CHECK (tamano_bytes > 0 AND tamano_bytes <= 26214400 AND octet_length(contenido) = tamano_bytes),
  CONSTRAINT gas_original_sha256_check CHECK (sha256 ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_gas_originales_programa ON gas_archivos_originales(programa_id, created_at);
--> statement-breakpoint
-- Las consultas del historial no tienen que recorrer toda la auditoría.
CREATE INDEX IF NOT EXISTS idx_auditoria_gas_eliminaciones
  ON auditoria_acciones ((datos_antes->>'programaId'), created_at DESC)
  WHERE accion = 'gas_importacion.eliminar';
