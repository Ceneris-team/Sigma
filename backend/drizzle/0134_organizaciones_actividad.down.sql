-- Revierte 0134_organizaciones_actividad.sql (HU-46 · SIG-596).
-- ANTES: volver al código sin indicadores; GET /organizaciones/indicadores
-- lee esta tabla. Se pierde la historia acumulada desde la migración.
DROP TRIGGER IF EXISTS ht46_actividad ON organizaciones;
DROP FUNCTION IF EXISTS ht46_registrar_actividad();
DROP TABLE IF EXISTS organizaciones_actividad;
