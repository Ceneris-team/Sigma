-- HU-47-T03: comprobante independiente de las cuentas y del almacenamiento de exportaciones.
CREATE TABLE certificados_baja (
  organizacion_id uuid PRIMARY KEY REFERENCES bajas_organizacion(organizacion_id),
  folio uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  credencial text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  documento text,
  clave_publica_spki text,
  CHECK ((documento IS NULL) = (clave_publica_spki IS NULL)),
  CHECK (credencial ~ '^[a-f0-9]{64}$')
);
ALTER TABLE certificados_baja ENABLE ROW LEVEL SECURITY;
ALTER TABLE certificados_baja FORCE ROW LEVEL SECURITY;
CREATE POLICY plataforma_total ON certificados_baja FOR ALL TO sigma_plataforma
  USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE FUNCTION hu47_proteger_certificado() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.documento IS NOT NULL THEN
    RAISE EXCEPTION 'El certificado de eliminación es inmutable';
  END IF;
  IF NEW.documento IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM bajas_organizacion WHERE organizacion_id=NEW.organizacion_id AND estado='verificada'
  ) THEN
    RAISE EXCEPTION 'La baja debe estar verificada antes de emitir el certificado';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_hu47_proteger_certificado BEFORE UPDATE OR DELETE ON certificados_baja
  FOR EACH ROW EXECUTE FUNCTION hu47_proteger_certificado();
