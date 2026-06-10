-- HU Dosimetría: código de cadena por ficha y vínculo a cadena de custodia generada
ALTER TABLE fichas_monitoreo
  ADD COLUMN IF NOT EXISTS codigo_cadena varchar(30),
  ADD COLUMN IF NOT EXISTS cadena_custodia_id uuid REFERENCES cadenas_custodia(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_fichas_codigo_cadena
  ON fichas_monitoreo(codigo_cadena)
  WHERE codigo_cadena IS NOT NULL;
