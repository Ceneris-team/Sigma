-- Tercer estado del flujo campo→oficina de Cerro Verde (ver 0063): el
-- monitorista de campo ya no tiene botón "Guardar y generar reporte" — ahora
-- es "Pasar a revisión", que mueve la ficha de 'borrador' (privado, solo él
-- la ve) a 'pendiente_oficina' (cola compartida en la pestaña "Por
-- completar"). Un monitorista de oficina la retoma desde ahí y recién ella
-- puede "Generar reporte" (estado -> 'completa', como antes).
ALTER TYPE "public"."estado_ficha" ADD VALUE IF NOT EXISTS 'pendiente_oficina';
