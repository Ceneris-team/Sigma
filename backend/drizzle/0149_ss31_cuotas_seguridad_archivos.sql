-- SS-31 / HU-26. No copia, mueve ni elimina archivos existentes.
CREATE TABLE IF NOT EXISTS almacenamiento_subidas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES organizaciones(id) ON DELETE RESTRICT,
  url text UNIQUE,
  estado varchar(20) NOT NULL,
  tamano_bytes bigint NOT NULL,
  sha256 varchar(64) NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT almacenamiento_estado_check CHECK (estado IN ('limpio','cuarentena')),
  CONSTRAINT almacenamiento_tamano_check CHECK (tamano_bytes >= 0),
  CONSTRAINT almacenamiento_url_check CHECK ((estado='limpio' AND url LIKE '/uploads/%') OR (estado='cuarentena' AND url IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_almacenamiento_subidas_tenant ON almacenamiento_subidas(tenant_id);
ALTER TABLE almacenamiento_subidas ENABLE ROW LEVEL SECURITY;
ALTER TABLE almacenamiento_subidas FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_aislamiento ON almacenamiento_subidas;
CREATE POLICY tenant_aislamiento ON almacenamiento_subidas
  USING (tenant_id = NULLIF(current_setting('app.tenant_id',true),'')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id',true),'')::uuid);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='sigma_app') THEN
    GRANT SELECT,INSERT,UPDATE,DELETE ON almacenamiento_subidas TO sigma_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='sigma_plataforma') THEN
    GRANT ALL ON almacenamiento_subidas TO sigma_plataforma;
    EXECUTE 'DROP POLICY IF EXISTS plataforma_total ON almacenamiento_subidas';
    EXECUTE 'CREATE POLICY plataforma_total ON almacenamiento_subidas TO sigma_plataforma USING (true) WITH CHECK (true)';
  END IF;
END $$;
