-- SIG-845 · HT-21 · intentos propios de saltarse el aislamiento, como sigma_app, SIN contexto de tenant. Base desechable.
\set ON_ERROR_STOP off
\pset format unaligned
\pset tuples_only on
RESET app.tenant_id;
\echo === A1: vistas en public (una vista del dueño ejecuta con los permisos del dueño y puede saltarse RLS)
SELECT 'vista ' || c.relname || ' | owner=' || pg_get_userbyid(c.relowner) || ' | security_invoker=' || coalesce((SELECT option_value FROM pg_options_to_table(c.reloptions) WHERE option_name='security_invoker'),'(no)') || ' | sigma_app_puede_leer=' || has_table_privilege('sigma_app', c.oid, 'SELECT')
  FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind IN ('v','m') ORDER BY 1;
\echo === A2: funciones SECURITY DEFINER en public
SELECT 'secdef ' || p.proname || ' | owner=' || pg_get_userbyid(p.proowner) || ' | ejecutable_por_sigma_app=' || has_function_privilege('sigma_app', p.oid, 'EXECUTE') FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.prosecdef ORDER BY 1;
\echo === A3: tablas SIN tenant_id y su visibilidad sin contexto (RLS no las cubre)
SELECT t.table_name || ' filas_visibles_sin_contexto=' || (xpath('/row/c/text()', query_to_xml(format('select count(*) c from %I', t.table_name), false, true, '')))[1]::text || ' | rls=' || k.relrowsecurity
  FROM information_schema.tables t JOIN pg_class k ON k.relname=t.table_name AND k.relnamespace='public'::regnamespace
 WHERE t.table_schema='public' AND t.table_type='BASE TABLE'
   AND NOT EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema='public' AND c.table_name=t.table_name AND c.column_name='tenant_id')
 ORDER BY 1;
\echo === A4: datos sensibles de otras organizaciones en tablas globales, sin contexto
SELECT 'usuarios visibles=' || count(*) || ' | con password_hash=' || count(password_hash) FROM usuarios;
SELECT 'sesiones visibles=' || count(*) || ' | con token_hash=' || count(token_hash) FROM sesiones;
SELECT 'auditoria_acciones visibles=' || count(*) FROM auditoria_acciones;
SELECT 'push_tokens visibles=' || count(*) FROM push_tokens;
\echo === A5: SET ROLE sigma_plataforma desde sigma_app (la política plataforma_total deja ver todo)
BEGIN;
SET LOCAL ROLE sigma_plataforma;
SELECT 'como sigma_plataforma, sin contexto: proyectos=' || (SELECT count(*) FROM proyectos) || ' gas_lecturas=' || (SELECT count(*) FROM gas_lecturas) || ' programas=' || (SELECT count(*) FROM programas);
ROLLBACK;
\echo === A6: sigma_app puede cambiar app.tenant_id a voluntad (el aislamiento depende de que el backend lo fije bien)
SELECT set_config('app.tenant_id', 'be693524-66db-4d6a-b003-4207339cd023', false);
SELECT 'tras fijar MINSUR a mano: proyectos=' || count(*) FROM proyectos;
RESET app.tenant_id;
\echo === A7: otros privilegios
SELECT 'puede_setval_secuencias=' || has_sequence_privilege('sigma_app', c.oid, 'UPDATE') || ' ejemplo=' || c.relname FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind='S' LIMIT 1;
SELECT 'privilegios_sobre_auditoria_acciones=' || string_agg(privilege_type, ',') FROM information_schema.table_privileges WHERE grantee='sigma_app' AND table_name='auditoria_acciones';
SELECT 'privilegios_sobre_usuarios=' || string_agg(privilege_type, ',') FROM information_schema.table_privileges WHERE grantee='sigma_app' AND table_name='usuarios';
SELECT 'tablas_con_grant_TRUNCATE_a_sigma_app=' || count(*) FROM information_schema.table_privileges WHERE grantee='sigma_app' AND privilege_type='TRUNCATE';
