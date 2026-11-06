-- HU-27: las fichas capturadas sin conexión se suben solas al volver la señal,
-- y en campo la señal se corta a mitad de una petición: el servidor puede haber
-- creado la ficha y la respuesta no llegar nunca al dispositivo. Sin esto, el
-- reintento creaba la misma ficha (o la misma foto) dos veces.
--
-- El cliente manda `Idempotency-Key` (un id generado al guardar la ficha en el
-- dispositivo, más un sufijo por paso: ficha, firmas, foto N). La primera
-- petición con esa clave se ejecuta y su respuesta queda aquí; las siguientes
-- devuelven la misma respuesta sin volver a ejecutar nada.
--
-- No es una tabla de negocio (no va en TABLAS_NEGOCIO): es memoria técnica del
-- API, por usuario, y las claves son UUID aleatorios del dispositivo.
CREATE TABLE IF NOT EXISTS idempotencia_solicitudes (
  clave varchar(120) PRIMARY KEY,
  usuario_id uuid REFERENCES usuarios(id) ON DELETE CASCADE,
  ruta text NOT NULL,
  estado varchar(15) NOT NULL DEFAULT 'en_proceso' CHECK (estado IN ('en_proceso', 'completada')),
  codigo_http integer,
  respuesta jsonb,
  creado_en timestamptz NOT NULL DEFAULT now(),
  completado_en timestamptz
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_idempotencia_solicitudes_creado ON idempotencia_solicitudes(creado_en);
