-- HT-21 · SIG-259. Rol de la aplicación sin BYPASSRLS y rol de plataforma.
-- Requiere 0127_rls_tenant.sql. Se ejecuta con el rol dueño de las tablas.
--
-- sigma_app
--   Rol con el que debe conectar el backend (DATABASE_URL). No es superusuario,
--   no tiene BYPASSRLS y no es dueño de ninguna tabla, así que TODAS sus
--   consultas pasan por la política tenant_aislamiento de 0127: solo ve el
--   tenant que el backend fija en app.tenant_id al tomar cada conexión.
--   Se crea NOLOGIN y sin contraseña. Para habilitarlo, con el secreto del
--   entorno (nunca en Git):  npm run db:rol-app
--
-- sigma_plataforma
--   Rol sin login para las pocas lecturas que cruzan organizaciones: resolver
--   el espacio de la petición, login, invitaciones, tareas programadas y la
--   administración de espacios del owner. Tampoco tiene BYPASSRLS: ve todo por
--   la política plataforma_total, que solo aplica cuando el backend hace
--   SET ROLE sigma_plataforma dentro de comoPlataforma(). sigma_app es miembro
--   pero NOINHERIT, así que sin ese SET ROLE la política no le aplica.
--   Es un rol aparte y no un OR en tenant_aislamiento porque el OR impide usar
--   el índice por tenant (medido: seq scan en gas_lecturas).
--
-- Es repetible. Revertir: 0128_rol_aplicacion_rls.down.sql.

DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sigma_app') THEN
    CREATE ROLE sigma_app NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sigma_plataforma') THEN
    CREATE ROLE sigma_plataforma NOLOGIN;
  END IF;
  -- Se reafirma aunque ya existan: nadie debe haberles dado más poder.
  ALTER ROLE sigma_app NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT;
  ALTER ROLE sigma_plataforma NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO sigma_app', current_database());
END $roles$;

GRANT sigma_plataforma TO sigma_app;

GRANT USAGE ON SCHEMA public TO sigma_app, sigma_plataforma;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO sigma_app, sigma_plataforma;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO sigma_app, sigma_plataforma;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO sigma_app, sigma_plataforma;

-- Tablas que creen las próximas migraciones (las corre este mismo rol).
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO sigma_app, sigma_plataforma;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO sigma_app, sigma_plataforma;

DO $rls$
DECLARE
  tabla text;
  total integer := 0;
BEGIN
  FOR tabla IN
    SELECT tablename FROM pg_policies
     WHERE schemaname = 'public' AND policyname = 'tenant_aislamiento'
     ORDER BY tablename
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS plataforma_total ON %I', tabla);
    EXECUTE format(
      'CREATE POLICY plataforma_total ON %I AS PERMISSIVE FOR ALL TO sigma_plataforma '
      'USING (true) WITH CHECK (true)', tabla);
    total := total + 1;
  END LOOP;
  IF total = 0 THEN
    RAISE EXCEPTION 'HT-21: no hay políticas tenant_aislamiento. Aplicar antes 0127_rls_tenant.sql.';
  END IF;

  -- Un dueño de tabla no pasa por RLS: la app no puede serlo.
  IF EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND pg_get_userbyid(c.relowner) IN ('sigma_app', 'sigma_plataforma')
  ) THEN
    RAISE EXCEPTION 'HT-21: sigma_app o sigma_plataforma es dueño de objetos en public; reasignarlos al rol de migraciones.';
  END IF;
  RAISE NOTICE 'HT-21: rol sigma_app listo; plataforma_total en % tablas', total;
END $rls$;
