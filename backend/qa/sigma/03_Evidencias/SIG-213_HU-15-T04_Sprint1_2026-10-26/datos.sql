-- Datos SOLO para la base local sigma_qa_local (SIG-213 · HU-15-T04). Idempotente.
-- Tres cuentas de MINSUR que las pruebas bloquean a propósito, con la contraseña local de seed-minsur-access-local.mjs.
INSERT INTO usuarios (rol_id, programa_id, nombres, apellidos, email, password_hash, activo)
SELECT (SELECT id FROM roles WHERE nombre = 'supervisor'), m.programa_id, 'QA', 'Bloqueo ' || x.n, 'qa.bloqueo.' || x.n || '@local.test', m.password_hash, TRUE
FROM usuarios m CROSS JOIN (VALUES ('a'), ('b'), ('c')) AS x(n)
WHERE m.email = 'minsur.admin@local.test'
ON CONFLICT (email) DO NOTHING;

-- Estado inicial limpio en cada corrida.
UPDATE usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE email LIKE 'qa.bloqueo.%@local.test';
