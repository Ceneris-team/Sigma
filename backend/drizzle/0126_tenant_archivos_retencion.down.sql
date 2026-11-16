-- Revierte 0126: las seis tablas vuelven a depender solo de programa_id.
DO $migration$
DECLARE
  tabla text;
BEGIN
  FOREACH tabla IN ARRAY ARRAY[
    'retencion_archivos_pendientes', 'gas_archivos_originales', 'retencion_politicas',
    'retencion_bloqueos', 'retencion_recursos', 'retencion_ejecuciones'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS ht20_tenant ON %I', tabla);
    EXECUTE format('ALTER TABLE %I DROP COLUMN IF EXISTS tenant_id CASCADE', tabla);
  END LOOP;
END $migration$;
