-- HT-14 (B-02): las seis tablas creadas después de 0117 que se quedaron solo
-- con programa_id pasan a tener dueño explícito, como las 61 de HT-20.
-- gas_archivos_originales (0116b) y retencion_* (0117b_retencion_legal).
--
-- Igual que 0117: el tenant sale del padre verificado por el trigger
-- ht20_asignar_tenant, no hay tenant por defecto y no se puede cambiar.
-- Hoy programas.tenant_id = programas.id, así que el relleno no reparte nada:
-- copia el dueño del programa de cada fila. Repetible.
DO $migration$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY[
    'gas_archivos_originales', 'retencion_politicas', 'retencion_bloqueos',
    'retencion_recursos', 'retencion_ejecuciones', 'retencion_archivos_pendientes'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS tenant_id uuid', tabla);
    EXECUTE format(
      'UPDATE %I t SET tenant_id = p.tenant_id FROM programas p WHERE p.id = t.programa_id AND t.tenant_id IS NULL',
      tabla);
    EXECUTE format('ALTER TABLE %I ALTER COLUMN tenant_id SET NOT NULL', tabla);
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = format('%s_tenant_id_fkey', tabla)) THEN
      EXECUTE format(
        'ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (tenant_id) REFERENCES organizaciones(id) ON DELETE RESTRICT',
        tabla, format('%s_tenant_id_fkey', tabla));
    END IF;
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (tenant_id)', format('idx_%s_tenant', tabla), tabla);
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = left(format('fk_%s_programa_id_tenant', tabla), 63)) THEN
      EXECUTE format(
        'ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (programa_id, tenant_id) REFERENCES programas(id, tenant_id) ON DELETE CASCADE',
        tabla, left(format('fk_%s_programa_id_tenant', tabla), 63));
    END IF;
  END LOOP;

  -- Hijos con clave compuesta: el padre necesita (id, tenant_id) único.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_gas_archivos_originales_id_tenant') THEN
    ALTER TABLE gas_archivos_originales ADD CONSTRAINT uq_gas_archivos_originales_id_tenant UNIQUE (id, tenant_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_retencion_bloqueos_id_tenant') THEN
    ALTER TABLE retencion_bloqueos ADD CONSTRAINT uq_retencion_bloqueos_id_tenant UNIQUE (id, tenant_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_retencion_recursos_id_tenant') THEN
    ALTER TABLE retencion_recursos ADD CONSTRAINT uq_retencion_recursos_id_tenant UNIQUE (id, tenant_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_retencion_ejecuciones_id_tenant') THEN
    ALTER TABLE retencion_ejecuciones ADD CONSTRAINT uq_retencion_ejecuciones_id_tenant UNIQUE (id, tenant_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_retencion_archivos_pendientes_id_tenant') THEN
    ALTER TABLE retencion_archivos_pendientes ADD CONSTRAINT uq_retencion_archivos_pendientes_id_tenant UNIQUE (id, tenant_id);
  END IF;

  -- Un pendiente no puede apuntar al recurso de otra organización. La FK
  -- simple ya borra en cascada; esta solo comprueba la pertenencia.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_retencion_archivos_pendientes_recurso_registro_id_tenant') THEN
    ALTER TABLE retencion_archivos_pendientes ADD CONSTRAINT fk_retencion_archivos_pendientes_recurso_registro_id_tenant
      FOREIGN KEY (recurso_registro_id, tenant_id) REFERENCES retencion_recursos(id, tenant_id);
  END IF;
  -- El original de gases conserva su importación con ON DELETE SET NULL: con
  -- importacion_id NULL la clave compuesta no se evalúa (MATCH SIMPLE).
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_gas_archivos_originales_importacion_id_tenant') THEN
    ALTER TABLE gas_archivos_originales ADD CONSTRAINT fk_gas_archivos_originales_importacion_id_tenant
      FOREIGN KEY (importacion_id, tenant_id) REFERENCES gas_importaciones(id, tenant_id);
  END IF;
END $migration$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS ht20_tenant ON gas_archivos_originales;
--> statement-breakpoint
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON gas_archivos_originales
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"gas_archivos_originales","column":"programa_id","parent":"programas","key":"id","type":"uuid"},{"table":"gas_archivos_originales","column":"importacion_id","parent":"gas_importaciones","key":"id","type":"uuid"}]');
--> statement-breakpoint
DROP TRIGGER IF EXISTS ht20_tenant ON retencion_politicas;
--> statement-breakpoint
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON retencion_politicas
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"retencion_politicas","column":"programa_id","parent":"programas","key":"id","type":"uuid"}]');
--> statement-breakpoint
DROP TRIGGER IF EXISTS ht20_tenant ON retencion_bloqueos;
--> statement-breakpoint
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON retencion_bloqueos
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"retencion_bloqueos","column":"programa_id","parent":"programas","key":"id","type":"uuid"}]');
--> statement-breakpoint
DROP TRIGGER IF EXISTS ht20_tenant ON retencion_recursos;
--> statement-breakpoint
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON retencion_recursos
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"retencion_recursos","column":"programa_id","parent":"programas","key":"id","type":"uuid"}]');
--> statement-breakpoint
DROP TRIGGER IF EXISTS ht20_tenant ON retencion_ejecuciones;
--> statement-breakpoint
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON retencion_ejecuciones
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"retencion_ejecuciones","column":"programa_id","parent":"programas","key":"id","type":"uuid"}]');
--> statement-breakpoint
DROP TRIGGER IF EXISTS ht20_tenant ON retencion_archivos_pendientes;
--> statement-breakpoint
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON retencion_archivos_pendientes
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"retencion_archivos_pendientes","column":"programa_id","parent":"programas","key":"id","type":"uuid"},{"table":"retencion_archivos_pendientes","column":"recurso_registro_id","parent":"retencion_recursos","key":"id","type":"uuid"}]');
