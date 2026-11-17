-- Ejecutar en la base desechable antes de arrancar Nest, que cachea programas.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

WITH nuevas AS (
  INSERT INTO organizaciones (nombre, plan)
  SELECT codigo, 'estandar'
  FROM (
    SELECT 'QA18API' || n AS codigo FROM generate_series(1, 8) n
    UNION ALL SELECT 'QA18UI'
    UNION ALL SELECT 'QA18OTRA'
  ) codigos
  WHERE NOT EXISTS (SELECT 1 FROM programas WHERE programas.codigo = codigos.codigo)
  RETURNING id, nombre
)
INSERT INTO programas(id, tenant_id, codigo, nombre)
SELECT id, id, nombre, nombre FROM nuevas;

INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, programa_id)
SELECT roles.id, 'Prueba', 'HU18', 'qa18ui.admin@hu18.test',
  crypt('InicialHu18qa506!', gen_salt('bf', 4)), programas.id
FROM roles, programas
WHERE roles.nombre = 'administrador' AND programas.codigo = 'QA18UI'
ON CONFLICT (email) DO NOTHING;
