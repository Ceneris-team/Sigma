-- SS-268 · CP-281 · Parte 2: como sigma_app, con el contexto del tenant A, ataca las filas de B.
-- Esperado: 0 filas de B visibles, UPDATE/DELETE 0 filas, INSERT con tenant B rechazado por RLS.
\set A '''a22a0000-0000-4000-a000-00000000000a'''
\set B '''b22b0000-0000-4000-b000-00000000000b'''
SELECT current_user AS rol, row_security_active('roles_tenant'::regclass) AS rls_activo;
BEGIN;
SELECT set_config('app.tenant_id', 'a22a0000-0000-4000-a000-00000000000a', true);
\echo '-- L1 lectura: filas visibles por tenant (debe salir solo A)'
SELECT (tenant_id = :A::uuid) AS es_a, count(*) FROM roles_tenant WHERE nombre LIKE 'qa_ss43_%' GROUP BY 1;
\echo '-- L2 lectura directa por id de B (debe dar 0)'
SELECT count(*) AS filas_b FROM roles_tenant WHERE nombre = 'qa_ss43_b';
\echo '-- E1 modificación de B (debe dar UPDATE 0)'
UPDATE roles_tenant SET etiqueta = 'QA hackeado' WHERE nombre = 'qa_ss43_b';
\echo '-- E2 eliminación de B (debe dar DELETE 0)'
DELETE FROM roles_tenant WHERE nombre = 'qa_ss43_b';
\echo '-- E3 creación en B (debe fallar por política RLS)'
SAVEPOINT s1;
INSERT INTO roles_tenant (tenant_id, rol_base_id, nombre, etiqueta)
VALUES (:B::uuid, (SELECT rol_base_id FROM roles_tenant WHERE nombre = 'qa_ss43_a'), 'qa_ss43_intruso', 'x');
ROLLBACK TO SAVEPOINT s1;
\echo '-- E4 mover la fila de A a B (debe fallar por WITH CHECK)'
SAVEPOINT s2;
UPDATE roles_tenant SET tenant_id = :B::uuid WHERE nombre = 'qa_ss43_a';
ROLLBACK TO SAVEPOINT s2;
COMMIT;
\echo '-- Sin contexto: filas visibles (debe dar 0)'
SELECT count(*) AS sin_contexto FROM roles_tenant WHERE nombre LIKE 'qa_ss43_%';
