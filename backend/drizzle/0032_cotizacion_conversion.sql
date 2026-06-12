-- Agrega código de cotización auto-generado y timestamp de conversión a proyecto activo

ALTER TABLE oportunidades_comerciales
  ADD COLUMN IF NOT EXISTS codigo_cotizacion varchar(50),
  ADD COLUMN IF NOT EXISTS convertido_en timestamp with time zone,
  ADD COLUMN IF NOT EXISTS sede_minera_id uuid REFERENCES sedes_mineras(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_cotizacion_codigo
  ON oportunidades_comerciales(codigo_cotizacion)
  WHERE codigo_cotizacion IS NOT NULL;

-- Back-fill códigos para registros existentes sin código
WITH numerados AS (
  SELECT id,
         'COT-' || to_char(created_at, 'YYYY') || '-' || LPAD(ROW_NUMBER() OVER (ORDER BY created_at)::text, 3, '0') AS nuevo_codigo
  FROM oportunidades_comerciales
  WHERE codigo_cotizacion IS NULL
)
UPDATE oportunidades_comerciales oc
SET codigo_cotizacion = n.nuevo_codigo
FROM numerados n
WHERE oc.id = n.id;
