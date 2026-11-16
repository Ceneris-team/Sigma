-- HT-21 · SIG-258. Aislamiento por filas (RLS) en todas las tablas con tenant_id.
--
-- QUÉ HACE: activa ROW LEVEL SECURITY y crea la política `tenant_aislamiento`
-- en cada tabla base de `public` que tenga la columna tenant_id. La política
-- deja leer y escribir solo las filas cuyo tenant_id coincide con el de la
-- sesión, leído de la variable `app.tenant_id`. Sin esa variable (o vacía) la
-- comparación da NULL y la tabla se ve vacía: falla cerrado.
--
-- QUÉ NO HACE TODAVÍA:
--   - No usa FORCE ROW LEVEL SECURITY. El dueño de las tablas y los
--     superusuarios no pasan por RLS, y hoy el backend conecta así; con esta
--     migración sola el comportamiento de la app no cambia. El cambio real
--     llega con SIG-259: SET app.tenant_id por petición y una conexión de
--     aplicación que no es dueña de las tablas ni tiene BYPASSRLS.
--   - No abre ningún acceso entre organizaciones (alta de organizaciones,
--     login, tareas programadas). Eso lo da 0128 (SIG-259) con el rol
--     sigma_plataforma y una política aparte, sin tocar esta.
--
-- Es repetible. Recorre las tablas al aplicarse, así que cubre también las de
-- 0120, 0121, 0124 y 0126. Una tabla con tenant_id creada DESPUÉS de esta
-- migración debe activar RLS y crear la política en su propia migración;
-- `npm run db:verificar:organizaciones` falla si alguna queda sin ella.
-- Revertir: 0127_rls_tenant.down.sql.

-- Tenant de la sesión. Valor vacío = sin contexto. Un valor que no es UUID
-- lanza error en vez de devolver filas.
CREATE OR REPLACE FUNCTION sigma_tenant_actual() RETURNS uuid
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT nullif(current_setting('app.tenant_id', true), '')::uuid
$$;

-- Predicado único de todas las políticas. SQL simple y sin SECURITY DEFINER
-- para que el planificador lo expanda y use el índice idx_<tabla>_tenant.
CREATE OR REPLACE FUNCTION sigma_tenant_permitido(fila_tenant uuid) RETURNS boolean
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT fila_tenant = sigma_tenant_actual()
$$;

DO $rls$
DECLARE
  tabla text;
  total integer := 0;
BEGIN
  FOR tabla IN
    SELECT c.table_name
      FROM information_schema.columns c
      JOIN information_schema.tables t
        ON t.table_schema = c.table_schema AND t.table_name = c.table_name
     WHERE c.table_schema = 'public' AND c.column_name = 'tenant_id'
       AND t.table_type = 'BASE TABLE'
     ORDER BY c.table_name
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tabla);
    EXECUTE format('DROP POLICY IF EXISTS tenant_aislamiento ON %I', tabla);
    EXECUTE format(
      'CREATE POLICY tenant_aislamiento ON %I AS PERMISSIVE FOR ALL TO PUBLIC '
      'USING (sigma_tenant_permitido(tenant_id)) '
      'WITH CHECK (sigma_tenant_permitido(tenant_id))', tabla);
    total := total + 1;
  END LOOP;
  IF total = 0 THEN
    RAISE EXCEPTION 'HT-21: no hay tablas con tenant_id. Aplicar antes 0117 (HT-20).';
  END IF;
  RAISE NOTICE 'HT-21: RLS activo en % tablas con tenant_id', total;
END $rls$;
