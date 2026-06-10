-- DNI de ejemplo para probar fichas de campo (72521423)
INSERT INTO personal (dni, nombres, apellidos, cargo, disponibilidad, activo)
VALUES (
  '72521423',
  'Trabajador',
  'Demo Campo',
  'Operador de campo',
  'disponible',
  TRUE
)
ON CONFLICT (dni) DO UPDATE SET
  nombres = EXCLUDED.nombres,
  apellidos = EXCLUDED.apellidos,
  cargo = EXCLUDED.cargo,
  activo = TRUE;
