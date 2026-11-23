ALTER TABLE public.cadenas_custodia
  ADD COLUMN IF NOT EXISTS pdf_firmado bytea,
  ADD COLUMN IF NOT EXISTS hash_token_verificacion char(64);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cadenas_custodia_token_verificacion
  ON public.cadenas_custodia(hash_token_verificacion);

CREATE OR REPLACE FUNCTION public.sigma_proteger_cadena_firmada()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.pdf_firmado IS NOT NULL AND (
    NEW.estado NOT IN ('firmada', 'anulada')
    OR ROW(NEW.pdf_firmado, NEW.hash_documento, NEW.hash_token_verificacion, NEW.firmado_en)
       IS DISTINCT FROM
       ROW(OLD.pdf_firmado, OLD.hash_documento, OLD.hash_token_verificacion, OLD.firmado_en)
  ) THEN
    RAISE EXCEPTION 'El documento firmado y su sello de tiempo son inmutables';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_proteger_cadena_firmada ON public.cadenas_custodia;
CREATE TRIGGER trg_proteger_cadena_firmada
  BEFORE UPDATE OF estado, pdf_firmado, hash_documento, hash_token_verificacion, firmado_en
  ON public.cadenas_custodia
  FOR EACH ROW EXECUTE FUNCTION public.sigma_proteger_cadena_firmada();
