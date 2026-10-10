-- Revierte 0089: devuelve lo de Cerro Verde a los agentes de San Martín y
-- borra las 7 copias.
--
-- ⚠ Es el único `.down` de la Fase 1 que BORRA filas. Solo borra las 7 copias
-- que 0089 creó, identificadas por programa y clave, y únicamente después de
-- haber repuntado a SM todo lo que colgaba de ellas. Si alguna copia tiene
-- referencias que estos UPDATE no cubren, el DELETE falla por la FK en vez de
-- arrastrarlas: eso es lo que se quiere.
--
-- ⚠ Si entretanto se creó en Cerro Verde una ficha de un agente que SOLO existe
-- como copia (es decir, con datos nuevos de verdad), al revertir esa ficha pasa
-- a colgar del agente de San Martín y vuelve a cruzar los dos programas. Mira
-- qué hay antes de ejecutarlo:
--   SELECT a.clave, COUNT(f.id) FROM agentes_monitoreo a
--     JOIN programas g ON g.id = a.programa_id AND g.codigo = 'CV'
--     LEFT JOIN fichas_monitoreo f ON f.agente_id = a.id
--    WHERE a.clave IN ('dosimetria','sonometria','iluminacion','humos-metalicos',
--                      'gases-voc','vibracion-cuerpo-completo','vibracion-mano-brazo')
--    GROUP BY a.clave;

UPDATE fichas_monitoreo f SET agente_id = sm_a.id
  FROM agentes_monitoreo cv_a
  JOIN programas cv ON cv.id = cv_a.programa_id AND cv.codigo = 'CV' AND cv.es_demo = FALSE
  JOIN programas sm ON sm.codigo = 'SM' AND sm.es_demo = FALSE
  JOIN agentes_monitoreo sm_a ON sm_a.programa_id = sm.id AND sm_a.nombre = cv_a.nombre
 WHERE f.agente_id = cv_a.id
   AND cv_a.clave IN ('dosimetria', 'sonometria', 'iluminacion', 'humos-metalicos',
                      'gases-voc', 'vibracion-cuerpo-completo', 'vibracion-mano-brazo');

--> statement-breakpoint
UPDATE cadenas_custodia c SET agente_id = sm_a.id
  FROM agentes_monitoreo cv_a
  JOIN programas cv ON cv.id = cv_a.programa_id AND cv.codigo = 'CV' AND cv.es_demo = FALSE
  JOIN programas sm ON sm.codigo = 'SM' AND sm.es_demo = FALSE
  JOIN agentes_monitoreo sm_a ON sm_a.programa_id = sm.id AND sm_a.nombre = cv_a.nombre
 WHERE c.agente_id = cv_a.id
   AND cv_a.clave IN ('dosimetria', 'sonometria', 'iluminacion', 'humos-metalicos',
                      'gases-voc', 'vibracion-cuerpo-completo', 'vibracion-mano-brazo');

--> statement-breakpoint
UPDATE contadores_codigo_ficha t SET agente_id = sm_a.id
  FROM agentes_monitoreo cv_a
  JOIN programas cv ON cv.id = cv_a.programa_id AND cv.codigo = 'CV' AND cv.es_demo = FALSE
  JOIN programas sm ON sm.codigo = 'SM' AND sm.es_demo = FALSE
  JOIN agentes_monitoreo sm_a ON sm_a.programa_id = sm.id AND sm_a.nombre = cv_a.nombre
 WHERE t.agente_id = cv_a.id
   AND cv_a.clave IN ('dosimetria', 'sonometria', 'iluminacion', 'humos-metalicos',
                      'gases-voc', 'vibracion-cuerpo-completo', 'vibracion-mano-brazo');

--> statement-breakpoint
UPDATE evaluaciones_programadas e SET agente_id = sm_a.id
  FROM agentes_monitoreo cv_a
  JOIN programas cv ON cv.id = cv_a.programa_id AND cv.codigo = 'CV' AND cv.es_demo = FALSE
  JOIN programas sm ON sm.codigo = 'SM' AND sm.es_demo = FALSE
  JOIN agentes_monitoreo sm_a ON sm_a.programa_id = sm.id AND sm_a.nombre = cv_a.nombre
 WHERE e.agente_id = cv_a.id
   AND cv_a.clave IN ('dosimetria', 'sonometria', 'iluminacion', 'humos-metalicos',
                      'gases-voc', 'vibracion-cuerpo-completo', 'vibracion-mano-brazo');

--> statement-breakpoint
UPDATE proyecto_metas_monitoreo p SET agente_id = sm_a.id
  FROM agentes_monitoreo cv_a
  JOIN programas cv ON cv.id = cv_a.programa_id AND cv.codigo = 'CV' AND cv.es_demo = FALSE
  JOIN programas sm ON sm.codigo = 'SM' AND sm.es_demo = FALSE
  JOIN agentes_monitoreo sm_a ON sm_a.programa_id = sm.id AND sm_a.nombre = cv_a.nombre
 WHERE p.agente_id = cv_a.id
   AND cv_a.clave IN ('dosimetria', 'sonometria', 'iluminacion', 'humos-metalicos',
                      'gases-voc', 'vibracion-cuerpo-completo', 'vibracion-mano-brazo');

--> statement-breakpoint
DELETE FROM agentes_monitoreo a
 USING programas g
 WHERE g.id = a.programa_id
   AND g.codigo = 'CV' AND g.es_demo = FALSE
   AND a.clave IN ('dosimetria', 'sonometria', 'iluminacion', 'humos-metalicos',
                   'gases-voc', 'vibracion-cuerpo-completo', 'vibracion-mano-brazo');
