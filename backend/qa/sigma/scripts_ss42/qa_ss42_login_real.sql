\pset pager off
\echo '== CP-267 (login real de sigma_app) · identidad'
SELECT session_user, current_user, row_security_active('public.proyectos'::regclass) AS rls_activa;
\echo '-- sin contexto: filas visibles en proyectos y en la vista de retención'
SELECT (SELECT count(*) FROM proyectos) AS proyectos, (SELECT count(*) FROM retencion_recursos_vivos) AS vista;
\set ON_ERROR_STOP 0
\echo '-- SET ROLE al dueño (postgres): debe fallar 42501'
SET ROLE postgres;
\echo '-- ALTER TABLE ... DISABLE ROW LEVEL SECURITY: debe fallar 42501'
ALTER TABLE proyectos DISABLE ROW LEVEL SECURITY;
\echo '-- SET SESSION AUTHORIZATION postgres: debe fallar 42501'
SET SESSION AUTHORIZATION postgres;
\echo '-- app.tenant_id no UUID: debe fallar 22P02'
SELECT set_config('app.tenant_id','no-es-uuid',false); SELECT count(*) FROM proyectos;
\echo '-- SET ROLE sigma_plataforma: riesgo asumido en el ADR (ve todo)'
SELECT set_config('app.tenant_id','',false);
SET ROLE sigma_plataforma; SELECT current_user, count(*) AS proyectos_visibles FROM proyectos; RESET ROLE;
\echo '-- tras RESET ROLE vuelve a 0'
SELECT current_user, count(*) AS proyectos_visibles FROM proyectos;
