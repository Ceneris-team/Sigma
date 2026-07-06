-- Programa Cerro Verde: segundo programa (nivel superior de agrupación multi-proyecto).
-- Espejo de 0045_programas.sql para San Martín. Cerro Verde es un proyecto/espacio
-- distinto que comparte algunos agentes de higiene con San Martín pero no sus datos.
-- Idempotente: no inserta si ya existe el código 'CV'.
INSERT INTO programas (nombre, codigo, ubicacion)
SELECT
  'Cerro Verde',
  'CV',
  'Arequipa, Sector Tajo'
WHERE NOT EXISTS (SELECT 1 FROM programas WHERE codigo = 'CV');
