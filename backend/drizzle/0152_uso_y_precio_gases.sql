CREATE TABLE gas_uso_mensual (
  programa_id uuid NOT NULL,
  tenant_id uuid NOT NULL REFERENCES organizaciones(id),
  mes date NOT NULL,
  importaciones bigint NOT NULL DEFAULT 0 CHECK (importaciones >= 0),
  lecturas bigint NOT NULL DEFAULT 0 CHECK (lecturas >= 0),
  consultas_ia bigint NOT NULL DEFAULT 0 CHECK (consultas_ia >= 0),
  PRIMARY KEY (programa_id, mes),
  FOREIGN KEY (programa_id, tenant_id) REFERENCES programas(id, tenant_id) ON DELETE CASCADE
);
CREATE INDEX idx_gas_uso_mensual_tenant ON gas_uso_mensual(tenant_id);
ALTER TABLE gas_uso_mensual ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_aislamiento ON gas_uso_mensual
  USING (sigma_tenant_permitido(tenant_id)) WITH CHECK (sigma_tenant_permitido(tenant_id));
CREATE POLICY plataforma_total ON gas_uso_mensual FOR ALL TO sigma_plataforma
  USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON gas_uso_mensual TO sigma_app, sigma_plataforma;
--> statement-breakpoint
CREATE FUNCTION gas_contar_archivos_y_lecturas() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO gas_uso_mensual (programa_id, tenant_id, mes, importaciones, lecturas)
  SELECT programa_id, tenant_id, date_trunc('month', timezone('UTC', now()))::date,
         CASE WHEN TG_TABLE_NAME = 'gas_importaciones' THEN count(*) ELSE 0 END,
         CASE WHEN TG_TABLE_NAME = 'gas_lecturas' THEN count(*) ELSE 0 END
    FROM filas_insertadas
   GROUP BY programa_id, tenant_id
   ORDER BY programa_id
  ON CONFLICT (programa_id, mes) DO UPDATE SET
    importaciones = gas_uso_mensual.importaciones + EXCLUDED.importaciones,
    lecturas = gas_uso_mensual.lecturas + EXCLUDED.lecturas;
  RETURN NULL;
END;
$$;
CREATE TRIGGER gas_contar_importacion AFTER INSERT ON gas_importaciones
  REFERENCING NEW TABLE AS filas_insertadas
  FOR EACH STATEMENT EXECUTE FUNCTION gas_contar_archivos_y_lecturas();
CREATE TRIGGER gas_contar_lecturas AFTER INSERT ON gas_lecturas
  REFERENCING NEW TABLE AS filas_insertadas
  FOR EACH STATEMENT EXECUTE FUNCTION gas_contar_archivos_y_lecturas();
--> statement-breakpoint
CREATE TABLE gas_precios_aprobados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  monto numeric(12, 2) NOT NULL CHECK (monto > 0),
  moneda varchar(3) NOT NULL CHECK (moneda ~ '^[A-Z]{3}$'),
  tope_detectores integer NOT NULL CHECK (tope_detectores > 0),
  aprobado_por varchar(160) NOT NULL CHECK (btrim(aprobado_por) <> ''),
  referencia varchar(400) NOT NULL CHECK (btrim(referencia) <> ''),
  fecha_aprobacion date NOT NULL,
  registrado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  registrado_en timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE gas_precios_aprobados ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON gas_precios_aprobados FROM sigma_app, sigma_plataforma;
GRANT SELECT, INSERT ON gas_precios_aprobados TO sigma_plataforma;
CREATE POLICY plataforma_lectura ON gas_precios_aprobados FOR SELECT TO sigma_plataforma USING (true);
CREATE POLICY plataforma_registro ON gas_precios_aprobados FOR INSERT TO sigma_plataforma WITH CHECK (true);
