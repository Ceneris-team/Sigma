-- Tipo de equipo para ficha de campo Radiación UV (GLO-PY-PR-01-F-07)
-- Idempotente: seguro ejecutar varias veces.

INSERT INTO tipos_equipo (nombre, descripcion, activo)
VALUES (
  'Radiómetro UV',
  'Equipo para medición de radiación ultravioleta (UVA/UVB).',
  TRUE
)
ON CONFLICT (nombre) DO UPDATE SET
  descripcion = EXCLUDED.descripcion,
  activo = TRUE;
