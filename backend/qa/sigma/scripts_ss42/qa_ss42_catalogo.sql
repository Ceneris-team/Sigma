-- SS-42 · HT-25 · Verificación independiente de QA del catálogo RLS (no usa el verificador del dev).
-- Solo lectura. CP-261, CP-262, CP-263.
-- Uso: psql -v ON_ERROR_STOP=1 -f qa_ss42_catalogo.sql <base desechable, como dueño>
\pset pager off

\echo '== CP-261 · tablas con tenant_id en cualquier esquema de usuario'
SELECT n.nspname AS esquema, count(*) AS tablas
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
WHERE c.relkind IN ('r', 'p') AND n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg_toast%'
GROUP BY 1 ORDER BY 1;

\echo '== CP-261 · resumen: RLS activa, FORCE y políticas por tabla con tenant_id'
DROP TABLE IF EXISTS pg_temp.qa_ss42_rls;
CREATE TEMP TABLE qa_ss42_rls AS
SELECT n.nspname AS esquema, c.relname AS tabla, c.relrowsecurity AS rls, c.relforcerowsecurity AS forzada,
  pg_get_userbyid(c.relowner) AS dueno,
  (SELECT count(*) FROM pg_policy p WHERE p.polrelid = c.oid) AS politicas,
  EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid AND p.polname = 'tenant_aislamiento'
            AND p.polcmd = '*' AND p.polpermissive AND p.polroles = '{0}'
            AND pg_get_expr(p.polqual, p.polrelid) = 'sigma_tenant_permitido(tenant_id)'
            AND pg_get_expr(p.polwithcheck, p.polrelid) = 'sigma_tenant_permitido(tenant_id)') AS tenant_ok,
  EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid AND p.polname = 'plataforma_total'
            AND p.polcmd = '*' AND p.polroles = ARRAY[(SELECT oid FROM pg_roles WHERE rolname = 'sigma_plataforma')]
            AND pg_get_expr(p.polqual, p.polrelid) = 'true'
            AND pg_get_expr(p.polwithcheck, p.polrelid) = 'true') AS plataforma_ok
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
WHERE c.relkind IN ('r', 'p') AND n.nspname NOT IN ('pg_catalog', 'information_schema');
SELECT count(*) AS tablas_con_tenant,
       count(*) FILTER (WHERE rls) AS con_rls,
       count(*) FILTER (WHERE tenant_ok) AS con_tenant_aislamiento_correcta,
       count(*) FILTER (WHERE plataforma_ok) AS con_plataforma_total_correcta,
       count(*) FILTER (WHERE forzada) AS con_force,
       count(*) FILTER (WHERE politicas > 2) AS con_politicas_extra
FROM qa_ss42_rls;
\echo '-- tablas que fallan alguna condición (deben ser 0)'
SELECT * FROM qa_ss42_rls WHERE NOT (rls AND tenant_ok AND plataforma_ok) OR politicas <> 2 ORDER BY 1, 2;

\echo '== CP-261 · políticas que no son las dos esperadas, en cualquier tabla (deben ser 0)'
SELECT c.relname, p.polname, p.polcmd, p.polpermissive, pg_get_expr(p.polqual, p.polrelid) AS using_expr
FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
WHERE p.polname NOT IN ('tenant_aislamiento', 'plataforma_total') ORDER BY 1, 2;

\echo '== CP-261 · definición del predicado sigma_tenant_permitido'
SELECT p.proname, p.prosecdef AS security_definer, p.provolatile, pg_get_functiondef(p.oid) AS definicion
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = 'sigma_tenant_permitido';

\echo '== CP-261 · tablas con RLS activa pero sin tenant_id (informativo)'
SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
WHERE c.relkind = 'r' AND c.relrowsecurity
  AND NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped)
ORDER BY 1;

\echo '== CP-262 · vistas que dependen (directa o indirectamente) de tablas con RLS y su security_invoker'
WITH RECURSIVE dep(vista, base) AS (
  SELECT DISTINCT v.oid, d.refobjid
  FROM pg_class v
  JOIN pg_rewrite r ON r.ev_class = v.oid
  JOIN pg_depend d ON d.objid = r.oid AND d.classid = 'pg_rewrite'::regclass AND d.refobjid <> v.oid
  WHERE v.relkind IN ('v', 'm')
  UNION
  SELECT dep.vista, d.refobjid
  FROM dep
  JOIN pg_class b ON b.oid = dep.base AND b.relkind IN ('v', 'm')
  JOIN pg_rewrite r ON r.ev_class = b.oid
  JOIN pg_depend d ON d.objid = r.oid AND d.classid = 'pg_rewrite'::regclass AND d.refobjid <> b.oid
)
SELECT n.nspname AS esquema, v.relname AS vista,
       CASE v.relkind WHEN 'v' THEN 'vista' ELSE 'materializada' END AS tipo,
       coalesce(v.reloptions::text, '') AS opciones,
       coalesce('security_invoker=true' = ANY (v.reloptions) OR 'security_invoker=on' = ANY (v.reloptions), false) AS invoker,
       string_agg(DISTINCT b.relname, ', ') AS tablas_con_rls
FROM dep
JOIN pg_class v ON v.oid = dep.vista
JOIN pg_namespace n ON n.oid = v.relnamespace
JOIN pg_class b ON b.oid = dep.base AND b.relkind = 'r' AND b.relrowsecurity
WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
GROUP BY 1, 2, 3, 4, 5 ORDER BY 1, 2;

\echo '== CP-262 · vistas materializadas en esquemas de usuario (RLS no aplica a ellas; deben ser 0 con datos de tenant)'
SELECT schemaname, matviewname, matviewowner FROM pg_matviews
WHERE schemaname NOT IN ('pg_catalog', 'information_schema') ORDER BY 1, 2;

\echo '== CP-262 · funciones SECURITY DEFINER y si sigma_app o PUBLIC pueden ejecutarlas'
SELECT n.nspname AS esquema, p.proname AS funcion, pg_get_userbyid(p.proowner) AS dueno,
       pg_get_function_result(p.oid) AS devuelve,
       has_function_privilege('sigma_app', p.oid, 'EXECUTE') AS sigma_app_ejecuta,
       coalesce(p.proacl::text, '(por defecto: PUBLIC)') AS acl
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE p.prosecdef AND n.nspname NOT IN ('pg_catalog', 'information_schema') ORDER BY 1, 2;

\echo '== CP-263 · atributos de los roles de la aplicación'
SELECT rolname, rolsuper, rolbypassrls, rolinherit, rolcanlogin, rolcreaterole, rolcreatedb, rolreplication
FROM pg_roles WHERE rolname IN ('sigma_app', 'sigma_plataforma') ORDER BY 1;

\echo '== CP-263 · membresías de sigma_app'
SELECT r.rolname AS miembro_de, m.admin_option, m.inherit_option, m.set_option
FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.roleid
WHERE m.member = (SELECT oid FROM pg_roles WHERE rolname = 'sigma_app') ORDER BY 1;

\echo '== CP-263 · objetos de los que sigma_app o sigma_plataforma son dueños (deben ser 0)'
SELECT pg_get_userbyid(c.relowner) AS dueno, count(*) AS objetos
FROM pg_class c WHERE pg_get_userbyid(c.relowner) IN ('sigma_app', 'sigma_plataforma') GROUP BY 1;

\echo '== CP-263 · roles con BYPASSRLS o superusuario en la base (informativo)'
SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE (rolsuper OR rolbypassrls) AND rolname NOT LIKE 'pg\_%' ORDER BY 1;

\echo '== CP-263 · dueño de las tablas con tenant_id'
SELECT dueno, count(*) AS tablas FROM qa_ss42_rls GROUP BY 1;
