-- Revierte 0128_rol_aplicacion_rls.sql (HT-21 · SIG-259).
-- ANTES: volver DATABASE_URL al rol anterior y reiniciar el backend; con
-- sesiones abiertas de sigma_app el DROP ROLE falla.
DO $rls$
DECLARE
  tabla text;
BEGIN
  FOR tabla IN
    SELECT tablename FROM pg_policies WHERE schemaname = 'public' AND policyname = 'plataforma_total'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS plataforma_total ON %I', tabla);
  END LOOP;
END $rls$;

DO $roles$
DECLARE
  rol text;
BEGIN
  FOREACH rol IN ARRAY ARRAY['sigma_app', 'sigma_plataforma'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = rol) THEN
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', rol);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', rol);
      EXECUTE format('DROP OWNED BY %I', rol);
      EXECUTE format('DROP ROLE %I', rol);
    END IF;
  END LOOP;
END $roles$;
