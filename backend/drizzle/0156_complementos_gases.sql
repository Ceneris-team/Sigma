CREATE TABLE complementos_gases (
  programa_id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES organizaciones(id),
  contratado_en timestamptz,
  prueba_hasta timestamptz,
  CONSTRAINT fk_complementos_gases_programa_id_tenant FOREIGN KEY (programa_id, tenant_id) REFERENCES programas(id, tenant_id) ON DELETE CASCADE,
  CHECK (contratado_en IS NOT NULL OR prueba_hasta IS NOT NULL)
);
CREATE INDEX idx_complementos_gases_tenant ON complementos_gases (tenant_id);

ALTER TABLE complementos_gases ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_aislamiento ON complementos_gases FOR ALL TO sigma_app
  USING (sigma_tenant_permitido(tenant_id)) WITH CHECK (sigma_tenant_permitido(tenant_id));
REVOKE INSERT, UPDATE, DELETE ON complementos_gases FROM sigma_app;
GRANT SELECT ON complementos_gases TO sigma_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON complementos_gases TO sigma_plataforma;
CREATE POLICY plataforma_total ON complementos_gases FOR ALL TO sigma_plataforma
  USING (true) WITH CHECK (true);
