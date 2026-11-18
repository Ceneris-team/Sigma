-- Revierte 0133_organizaciones_suspension.sql (HU-46 · SIG-595).
-- ANTES: volver al código sin suspensión; el actual lee estas columnas en cada
-- petición autenticada (JwtStrategy) y sin ellas el API entero responde 500.
-- El historial queda en auditoria_acciones, que no se toca.
ALTER TABLE organizaciones DROP CONSTRAINT IF EXISTS organizaciones_suspension_check;
ALTER TABLE organizaciones DROP COLUMN IF EXISTS suspendida_por;
ALTER TABLE organizaciones DROP COLUMN IF EXISTS motivo_suspension;
ALTER TABLE organizaciones DROP COLUMN IF EXISTS suspendida_en;
