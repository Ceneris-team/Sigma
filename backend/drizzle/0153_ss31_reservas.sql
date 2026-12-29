CREATE TABLE IF NOT EXISTS almacenamiento_reservas (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES organizaciones(id),
  bytes bigint NOT NULL CHECK (bytes >= 0),
  creada timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reservas_tenant ON almacenamiento_reservas(tenant_id, creada);
ALTER TABLE almacenamiento_reservas ENABLE ROW LEVEL SECURITY;
ALTER TABLE almacenamiento_reservas FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_aislamiento ON almacenamiento_reservas;
CREATE POLICY tenant_aislamiento ON almacenamiento_reservas
  USING (tenant_id = NULLIF(current_setting('app.tenant_id',true),'')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id',true),'')::uuid);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='sigma_app') THEN
    GRANT SELECT,INSERT,DELETE ON almacenamiento_reservas TO sigma_app;
  END IF;
END $$;
