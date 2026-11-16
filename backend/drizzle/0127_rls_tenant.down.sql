-- Revierte 0127_rls_tenant.sql (HT-21 · SIG-258): quita la política y
-- desactiva RLS en las tablas con tenant_id. No toca datos.
-- Si SIG-259 ya está en uso, revertir antes su rol/conexión: sin RLS, una
-- conexión de aplicación vería todas las organizaciones.
DO $rls$
DECLARE
  tabla text;
BEGIN
  FOR tabla IN
    SELECT tablename FROM pg_policies
     WHERE schemaname = 'public' AND policyname = 'tenant_aislamiento'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS tenant_aislamiento ON %I', tabla);
    EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', tabla);
  END LOOP;
END $rls$;

DROP FUNCTION IF EXISTS sigma_tenant_permitido(uuid);
DROP FUNCTION IF EXISTS sigma_tenant_actual();
