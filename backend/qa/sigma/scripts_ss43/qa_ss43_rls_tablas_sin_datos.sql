-- SS-268 (SS-43 HT-26) · CP-281 · Ataque independiente a las 4 tablas que la suite HT-22 no siembra.
-- Parte 1 (como owner postgres): siembra una fila de A y una de B en roles_tenant y lmp_configuraciones.
-- Parte 2 (como sigma_app con app.tenant_id = A): intenta leer, modificar, borrar y crear filas de B.
-- Uso: psql -v ON_ERROR_STOP=0 -f este_archivo (la parte 2 se ejecuta con \c como sigma_app).
\set A '''a22a0000-0000-4000-a000-00000000000a'''
\set B '''b22b0000-0000-4000-b000-00000000000b'''

\echo '== Parte 1 · siembra (owner) =='
DELETE FROM roles_tenant WHERE nombre LIKE 'qa_ss43_%';
INSERT INTO roles_tenant (tenant_id, rol_base_id, nombre, etiqueta)
SELECT t, (SELECT id FROM roles ORDER BY nombre LIMIT 1), 'qa_ss43_' || s, 'QA SS-43 ' || s
FROM (VALUES (:A::uuid, 'a'), (:B::uuid, 'b')) v(t, s);
SELECT tenant_id = :A::uuid AS es_a, nombre FROM roles_tenant WHERE nombre LIKE 'qa_ss43_%' ORDER BY nombre;
