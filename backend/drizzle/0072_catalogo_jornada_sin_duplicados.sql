-- Catálogo "Jornada laboral" (Cerro Verde): quita los duplicados por mayúsculas.
--
-- `cv_jornada_laboral` quedó con CUATRO opciones que en realidad son dos:
-- '8 horas'/'8 Horas' y '12 horas'/'12 Horas'. Vienen de 0070, que sembró la
-- UNIÓN de los `JORNADA_OPTS` que cada cadena llevaba hardcodeados — la mayoría
-- en minúscula, pero Neblina Ácida y Ácido Inorgánico Volátil en mayúscula. Esa
-- migración dejó la limpieza para el supervisor a propósito; el cliente pidió
-- resolverlo en código porque el desplegable se ve repetido en TODAS las
-- cadenas (2026-08-25).
--
-- Se conserva la variante con mayúscula ('8 Horas', '12 Horas'), que es la que
-- usan los formatos Excel reales del cliente, y los `JORNADA_OPTS` de las 12
-- páginas que estaban en minúscula se igualan a esta misma forma.
--
-- ORDEN IMPORTANTE: primero se normaliza el valor ya guardado en las fichas y
-- luego se borra la opción. Las fichas guardan el TEXTO elegido, no el id del
-- catálogo (ver 0070), así que una ficha con '8 horas' se quedaría sin <option>
-- que le calce y el <select> se mostraría vacío — perdiendo el dato en el
-- siguiente guardado. Se tocan las tres copias del JSONB: la viva
-- (`datos_agente`) y las dos congeladas de trazabilidad campo/oficina
-- (`datos_agente_campo` / `datos_agente_oficina`, ver 0063).
--> statement-breakpoint
UPDATE fichas_monitoreo
SET datos_agente = jsonb_set(datos_agente, '{jornadaLaboral}', '"8 Horas"')
WHERE datos_agente->>'jornadaLaboral' = '8 horas';
--> statement-breakpoint
UPDATE fichas_monitoreo
SET datos_agente = jsonb_set(datos_agente, '{jornadaLaboral}', '"12 Horas"')
WHERE datos_agente->>'jornadaLaboral' = '12 horas';
--> statement-breakpoint
UPDATE fichas_monitoreo
SET datos_agente_campo = jsonb_set(datos_agente_campo, '{jornadaLaboral}', '"8 Horas"')
WHERE datos_agente_campo->>'jornadaLaboral' = '8 horas';
--> statement-breakpoint
UPDATE fichas_monitoreo
SET datos_agente_campo = jsonb_set(datos_agente_campo, '{jornadaLaboral}', '"12 Horas"')
WHERE datos_agente_campo->>'jornadaLaboral' = '12 horas';
--> statement-breakpoint
UPDATE fichas_monitoreo
SET datos_agente_oficina = jsonb_set(datos_agente_oficina, '{jornadaLaboral}', '"8 Horas"')
WHERE datos_agente_oficina->>'jornadaLaboral' = '8 horas';
--> statement-breakpoint
UPDATE fichas_monitoreo
SET datos_agente_oficina = jsonb_set(datos_agente_oficina, '{jornadaLaboral}', '"12 Horas"')
WHERE datos_agente_oficina->>'jornadaLaboral' = '12 horas';
--> statement-breakpoint
-- Ya sin fichas apuntando a ellas, se borran las variantes en minúscula.
DELETE FROM catalogo_opciones
WHERE campo = 'cv_jornada_laboral' AND valor IN ('8 horas', '12 horas');
--> statement-breakpoint
-- Las dos que quedan pasan a orden 1 y 2 (tenían 3 y 4 por ser las últimas de
-- la unión), para que el desplegable no arranque con huecos en la numeración.
UPDATE catalogo_opciones SET orden = 1 WHERE campo = 'cv_jornada_laboral' AND valor = '8 Horas';
--> statement-breakpoint
UPDATE catalogo_opciones SET orden = 2 WHERE campo = 'cv_jornada_laboral' AND valor = '12 Horas';
