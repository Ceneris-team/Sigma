-- "Base de datos" de Cerro Verde: tabla plana en el formato oficial auditado
-- (una fila por cadena aprobada, columnas exactas de "Base de datos de
-- monitoreos realizados CENERIS"). La mayoría de columnas se derivan de la
-- ficha en tiempo real; `base_datos_overrides` guarda las correcciones
-- manuales de gabinete/administrador de contrato para columnas que SIGMA no
-- captura hoy (p. ej. resultados de laboratorio que llegan días después) —
-- flujo: "clic en Editar" con confirmación, nunca se sobreescribe la ficha
-- original, solo esta capa de overrides puntual por columna.
ALTER TABLE fichas_monitoreo ADD COLUMN IF NOT EXISTS base_datos_overrides jsonb;
