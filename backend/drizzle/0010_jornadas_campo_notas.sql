-- Columna notas en jornadas_campo (formulario registrar jornadas de campo)
-- Idempotente

ALTER TABLE jornadas_campo ADD COLUMN IF NOT EXISTS notas TEXT;

COMMENT ON COLUMN jornadas_campo.notas IS 'Observaciones opcionales al registrar la jornada de campo';
