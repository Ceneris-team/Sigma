-- Fase 1, tarea 2 (segunda mitad): Cerro Verde deja de compartir filas de
-- agente con San Martín.
--
-- Tras 0087 los agentes se repartieron por `catalogo_san_martin`, y los que SM
-- y CV usaban A LA VEZ quedaron en SM. Esos son los que CV pierde en cuanto
-- `filtroPrograma` sea estricto, así que recibe su propia copia y todo lo suyo
-- se repunta a ella.
--
-- Son 6 agentes en 7 FILAS, no los 5 que suponía el plan de la fase. El mapeo
-- real no sale del slug de `AGENTES_CERRO_VERDE` (que es solo la etiqueta del
-- selector) sino del nombre CABLEADO en cada `page.tsx` de CV, que es con el que
-- resuelve contra `GET /monitoreo/agentes`:
--
--   /inicioCV/dosimetria       → 'Dosimetría'
--   /inicioCV/sonometria       → 'Sonometría'
--   /inicioCV/iluminacion      → 'Iluminación'
--   /inicioCV/humos-metalicos  → 'Humos Metálicos'   (no 'H. Metálicos')
--   /inicioCV/gases-voc        → 'COV'               ← el que faltaba en el plan
--   /inicioCV/vibracion        → 'Vibración Cuerpo Completo' o
--                                'Vibración Mano Brazo', según el radio
--                                `tipoVibracion` (vibracion/page.tsx)
--
-- Vibración NO se fusiona. La tarjeta única del selector de CV es agrupación de
-- interfaz; por debajo el formulario ya elige una de las dos filas. Duplicar las
-- dos y dejar el radio eligiendo no reescribe ninguna ficha guardada.
--
-- Hay que repuntar las CINCO tablas que referencian `agente_id`, no solo
-- `fichas_monitoreo`: una cadena de custodia o una meta que siguiera apuntando
-- al agente de SM volvería a cruzar los dos programas.
--
-- ADITIVA: inserta filas nuevas y cambia `agente_id` en filas de CV. No borra
-- nada y no toca ninguna fila de San Martín. Re-ejecutarla no hace nada.

-- ── Las 7 copias para Cerro Verde ───────────────────────────────────────────
INSERT INTO agentes_monitoreo
  (nombre, clave, descripcion, meta_puntos_por_dia, tipo_referencia, activo, catalogo_san_martin, programa_id)
SELECT origen.nombre,
       m.clave_cv,
       origen.descripcion,
       origen.meta_puntos_por_dia,
       origen.tipo_referencia,
       origen.activo,
       FALSE,
       cv.id
  FROM (VALUES
          ('Dosimetría',                'dosimetria'),
          ('Sonometría',                'sonometria'),
          ('Iluminación',               'iluminacion'),
          ('Humos Metálicos',           'humos-metalicos'),
          ('COV',                       'gases-voc'),
          ('Vibración Cuerpo Completo', 'vibracion-cuerpo-completo'),
          ('Vibración Mano Brazo',      'vibracion-mano-brazo')
       ) AS m(nombre, clave_cv)
  JOIN programas sm ON sm.codigo = 'SM' AND sm.es_demo = FALSE
  JOIN programas cv ON cv.codigo = 'CV' AND cv.es_demo = FALSE
  JOIN agentes_monitoreo origen
    ON origen.nombre = m.nombre AND origen.programa_id = sm.id
 WHERE NOT EXISTS (
         SELECT 1 FROM agentes_monitoreo ya
          WHERE ya.programa_id = cv.id AND ya.clave = m.clave_cv
       );

--> statement-breakpoint
-- ── Repuntar lo de CV a su copia: fichas_monitoreo ──────────────────────────
UPDATE fichas_monitoreo f
   SET agente_id = cv_a.id
  FROM agentes_monitoreo sm_a
  JOIN programas sm ON sm.id = sm_a.programa_id AND sm.codigo = 'SM' AND sm.es_demo = FALSE
  JOIN programas cv ON cv.codigo = 'CV' AND cv.es_demo = FALSE
  JOIN agentes_monitoreo cv_a ON cv_a.programa_id = cv.id AND cv_a.nombre = sm_a.nombre
 WHERE f.agente_id = sm_a.id
   AND f.proyecto_id IN (SELECT id FROM proyectos WHERE programa_id = cv.id);

--> statement-breakpoint
-- ── cadenas_custodia ────────────────────────────────────────────────────────
UPDATE cadenas_custodia c
   SET agente_id = cv_a.id
  FROM agentes_monitoreo sm_a
  JOIN programas sm ON sm.id = sm_a.programa_id AND sm.codigo = 'SM' AND sm.es_demo = FALSE
  JOIN programas cv ON cv.codigo = 'CV' AND cv.es_demo = FALSE
  JOIN agentes_monitoreo cv_a ON cv_a.programa_id = cv.id AND cv_a.nombre = sm_a.nombre
 WHERE c.agente_id = sm_a.id
   AND c.proyecto_id IN (SELECT id FROM proyectos WHERE programa_id = cv.id);

--> statement-breakpoint
-- ── contadores_codigo_ficha ─────────────────────────────────────────────────
UPDATE contadores_codigo_ficha t
   SET agente_id = cv_a.id
  FROM agentes_monitoreo sm_a
  JOIN programas sm ON sm.id = sm_a.programa_id AND sm.codigo = 'SM' AND sm.es_demo = FALSE
  JOIN programas cv ON cv.codigo = 'CV' AND cv.es_demo = FALSE
  JOIN agentes_monitoreo cv_a ON cv_a.programa_id = cv.id AND cv_a.nombre = sm_a.nombre
 WHERE t.agente_id = sm_a.id
   AND t.proyecto_id IN (SELECT id FROM proyectos WHERE programa_id = cv.id);

--> statement-breakpoint
-- ── evaluaciones_programadas ────────────────────────────────────────────────
UPDATE evaluaciones_programadas e
   SET agente_id = cv_a.id
  FROM agentes_monitoreo sm_a
  JOIN programas sm ON sm.id = sm_a.programa_id AND sm.codigo = 'SM' AND sm.es_demo = FALSE
  JOIN programas cv ON cv.codigo = 'CV' AND cv.es_demo = FALSE
  JOIN agentes_monitoreo cv_a ON cv_a.programa_id = cv.id AND cv_a.nombre = sm_a.nombre
 WHERE e.agente_id = sm_a.id
   AND e.proyecto_id IN (SELECT id FROM proyectos WHERE programa_id = cv.id);

--> statement-breakpoint
-- ── proyecto_metas_monitoreo ────────────────────────────────────────────────
UPDATE proyecto_metas_monitoreo p
   SET agente_id = cv_a.id
  FROM agentes_monitoreo sm_a
  JOIN programas sm ON sm.id = sm_a.programa_id AND sm.codigo = 'SM' AND sm.es_demo = FALSE
  JOIN programas cv ON cv.codigo = 'CV' AND cv.es_demo = FALSE
  JOIN agentes_monitoreo cv_a ON cv_a.programa_id = cv.id AND cv_a.nombre = sm_a.nombre
 WHERE p.agente_id = sm_a.id
   AND p.proyecto_id IN (SELECT id FROM proyectos WHERE programa_id = cv.id);

--> statement-breakpoint
-- ── Integridad: cero huérfanos y cero cruces entre programas ────────────────
DO $$
DECLARE
  copias int;
  esperadas int;
  cruces text;
  otros text;
BEGIN
  SELECT COUNT(*) INTO copias
    FROM agentes_monitoreo a JOIN programas g ON g.id = a.programa_id
   WHERE g.codigo = 'CV' AND g.es_demo = FALSE
     AND a.clave IN ('dosimetria', 'sonometria', 'iluminacion', 'humos-metalicos',
                     'gases-voc', 'vibracion-cuerpo-completo', 'vibracion-mano-brazo');

  -- HT-29: cada original de San Martín debe tener su copia. En las bases con
  -- datos son las 7; en una base vacía el catálogo de SM aún no se sembró
  -- (db:seed:agentes) y no hay nada que copiar.
  SELECT COUNT(*) INTO esperadas
    FROM agentes_monitoreo a JOIN programas g ON g.id = a.programa_id
   WHERE g.codigo = 'SM' AND g.es_demo = FALSE
     AND a.nombre IN ('Dosimetría', 'Sonometría', 'Iluminación', 'Humos Metálicos',
                      'COV', 'Vibración Cuerpo Completo', 'Vibración Mano Brazo');

  -- «Al menos»: en una base vacía Cerro Verde ya trae de sus propias
  -- migraciones algunos de estos agentes sin que San Martín tenga el original.
  IF copias < esperadas THEN
    RAISE EXCEPTION 'Cerro Verde debería tener al menos % copias de agente y tiene %.', esperadas, copias;
  END IF;

  -- Lo que esta migración es responsable de dejar en cero: nada de CV puede
  -- seguir apuntando a uno de los 7 agentes de San Martín. Un cruce con OTRO agente
  -- de SM (p. ej. un contador huérfano de "Gases") es previo y lo avisa el WARNING.
  SELECT string_agg(tabla || '=' || n::text, ', ') INTO cruces FROM (
    SELECT 'fichas_monitoreo' AS tabla, COUNT(*) AS n FROM fichas_monitoreo x
      JOIN proyectos p ON p.id = x.proyecto_id JOIN programas gp ON gp.id = p.programa_id
      JOIN agentes_monitoreo a ON a.id = x.agente_id JOIN programas ga ON ga.id = a.programa_id
     WHERE gp.codigo = 'CV' AND ga.codigo = 'SM'
       AND a.nombre IN ('Dosimetría', 'Sonometría', 'Iluminación', 'Humos Metálicos', 'COV', 'Vibración Cuerpo Completo', 'Vibración Mano Brazo')
    UNION ALL
    SELECT 'cadenas_custodia', COUNT(*) FROM cadenas_custodia x
      JOIN proyectos p ON p.id = x.proyecto_id JOIN programas gp ON gp.id = p.programa_id
      JOIN agentes_monitoreo a ON a.id = x.agente_id JOIN programas ga ON ga.id = a.programa_id
     WHERE gp.codigo = 'CV' AND ga.codigo = 'SM'
       AND a.nombre IN ('Dosimetría', 'Sonometría', 'Iluminación', 'Humos Metálicos', 'COV', 'Vibración Cuerpo Completo', 'Vibración Mano Brazo')
    UNION ALL
    SELECT 'contadores_codigo_ficha', COUNT(*) FROM contadores_codigo_ficha x
      JOIN proyectos p ON p.id = x.proyecto_id JOIN programas gp ON gp.id = p.programa_id
      JOIN agentes_monitoreo a ON a.id = x.agente_id JOIN programas ga ON ga.id = a.programa_id
     WHERE gp.codigo = 'CV' AND ga.codigo = 'SM'
       AND a.nombre IN ('Dosimetría', 'Sonometría', 'Iluminación', 'Humos Metálicos', 'COV', 'Vibración Cuerpo Completo', 'Vibración Mano Brazo')
    UNION ALL
    SELECT 'evaluaciones_programadas', COUNT(*) FROM evaluaciones_programadas x
      JOIN proyectos p ON p.id = x.proyecto_id JOIN programas gp ON gp.id = p.programa_id
      JOIN agentes_monitoreo a ON a.id = x.agente_id JOIN programas ga ON ga.id = a.programa_id
     WHERE gp.codigo = 'CV' AND ga.codigo = 'SM'
       AND a.nombre IN ('Dosimetría', 'Sonometría', 'Iluminación', 'Humos Metálicos', 'COV', 'Vibración Cuerpo Completo', 'Vibración Mano Brazo')
    UNION ALL
    SELECT 'proyecto_metas_monitoreo', COUNT(*) FROM proyecto_metas_monitoreo x
      JOIN proyectos p ON p.id = x.proyecto_id JOIN programas gp ON gp.id = p.programa_id
      JOIN agentes_monitoreo a ON a.id = x.agente_id JOIN programas ga ON ga.id = a.programa_id
     WHERE gp.codigo = 'CV' AND ga.codigo = 'SM'
       AND a.nombre IN ('Dosimetría', 'Sonometría', 'Iluminación', 'Humos Metálicos', 'COV', 'Vibración Cuerpo Completo', 'Vibración Mano Brazo')
  ) AS q WHERE n > 0;

  IF cruces IS NOT NULL THEN
    RAISE EXCEPTION 'Quedan filas de Cerro Verde apuntando a agentes de San Martín: %', cruces;
  END IF;

  -- Cualquier OTRO cruce entre programas (un proyecto de SM apuntando a un
  -- agente de CV, un demo apuntando fuera de su isla) no lo causó esta
  -- migración y no se corrige aquí: se avisa para que quede anotado.
  SELECT string_agg(gp || ' → ' || ga || ' = ' || n::text, ', ') INTO otros FROM (
    SELECT gp.codigo AS gp, ga.codigo AS ga, COUNT(*) AS n
      FROM fichas_monitoreo x
      JOIN proyectos p ON p.id = x.proyecto_id JOIN programas gp ON gp.id = p.programa_id
      JOIN agentes_monitoreo a ON a.id = x.agente_id JOIN programas ga ON ga.id = a.programa_id
     WHERE gp.id <> ga.id
     GROUP BY gp.codigo, ga.codigo
  ) AS q;

  IF otros IS NOT NULL THEN
    RAISE WARNING 'Fichas que cruzan programas y NO las causó esta migración: %', otros;
  END IF;

  RAISE NOTICE 'Cerro Verde tiene sus 7 copias y no queda ningún cruce pendiente.';
END $$;
