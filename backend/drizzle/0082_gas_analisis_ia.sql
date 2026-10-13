-- "Análisis de datos" (Cerro Verde): caché del análisis redactado por la IA.
--
-- Cada análisis es una llamada de pago a la API de Anthropic, y hasta ahora se
-- disparaba una por clic en "Analizar con IA": abrir dos veces la misma serie
-- costaba el doble por el mismo texto. Pero una serie ya importada no cambia,
-- así que su análisis tampoco: se guarda y se reutiliza.
--
-- La clave es la serie que se pidió (equipo + gas + rango + jornada legal, que
-- es la que normaliza el TWA). El rango se guarda como texto, con '' cuando no
-- se acotó, porque en PostgreSQL dos NULL no chocan en un UNIQUE y aquí sí
-- tienen que hacerlo.
--
-- `hechos_hash` es la huella del paquete de hechos que vio el modelo. Si se
-- vuelve a importar el periodo y las cifras cambian, la huella cambia y el
-- análisis guardado se descarta solo: nunca se muestra un texto que ya no
-- describe los datos.
--
-- Solo se guarda lo redactado por la IA (`motor: 'ia'`). El motor de reglas es
-- local y gratis: recalcularlo sale más barato que leerlo.
CREATE TABLE IF NOT EXISTS gas_analisis_ia (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  programa_id uuid NOT NULL REFERENCES programas(id) ON DELETE CASCADE,
  equipo varchar(60) NOT NULL,
  gas varchar(20) NOT NULL,
  -- Rango pedido, tal cual llegó ('' = sin acotar, toda la serie).
  desde varchar(19) NOT NULL DEFAULT '',
  hasta varchar(19) NOT NULL DEFAULT '',
  -- Jornada legal sobre la que se normalizó el TWA (8 o 12 h).
  jornada_horas smallint NOT NULL DEFAULT 8,
  -- SHA-256 del JSON de hechos enviado al modelo.
  hechos_hash char(64) NOT NULL,
  modelo varchar(60) NOT NULL,
  -- El objeto `Analisis` completo: resumen, hallazgos, recomendaciones, decisión.
  analisis jsonb NOT NULL,
  creado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (programa_id, equipo, gas, desde, hasta, jornada_horas)
);
