-- Sincronizar schema: agregar columnas faltantes en personal
-- La tabla personal en la BD fue creada sin algunas columnas del schema TS

ALTER TABLE personal
  ADD COLUMN IF NOT EXISTS area_nombre varchar(150);
