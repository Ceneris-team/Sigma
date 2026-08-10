-- Trazabilidad campo→oficina de una cadena de Cerro Verde (pedido de la
-- ingeniera Jenny): el monitorista de campo llena ~70% al crear la cadena, un
-- monitorista de oficina completa el resto y recién ahí genera el reporte.
-- No se distingue "campo"/"oficina" por un rol fijo del usuario, sino por el
-- orden de la acción sobre esta ficha puntual: quien la crea es "campo" para
-- ella, quien hace "Guardar y generar reporte" es "oficina" para ella (puede
-- ser la misma persona; no está bloqueado).
ALTER TABLE fichas_monitoreo
  ADD COLUMN IF NOT EXISTS datos_agente_campo jsonb,
  ADD COLUMN IF NOT EXISTS datos_agente_oficina jsonb,
  ADD COLUMN IF NOT EXISTS completado_por uuid,
  ADD COLUMN IF NOT EXISTS fecha_completado timestamptz;
