-- Ocultar sedes demo / unidades mineras fuera del catálogo San Martín (8 sedes)
UPDATE sedes_mineras
SET activa = FALSE, updated_at = now()
WHERE upper(nombre) IN (
  'UNIDAD MINERA CERRO VERDE',
  'UNIDAD MINERA SAN MARTIN',
  'UNIDAD MINERA TOQUEPALA',
  'ANTAMINA',
  'LAS BAMBAS'
)
OR upper(nombre) LIKE 'UNIDAD MINERA %';
