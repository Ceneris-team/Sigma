-- Revierte 0129_programa_norma_gases.sql (HU-34 · SIG-298).
-- ANTES: volver al código que compara el programa con 'MINSUR'; el actual lee
-- esta columna y sin ella la importación falla.
ALTER TABLE programas DROP COLUMN IF EXISTS norma_gases;
