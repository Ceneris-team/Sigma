/*
  Fase 2, criterio «localStorage ya no contiene ninguna configuración de
  espacios»: las notificaciones del panel pasan a la BD.

  Hasta aquí `notificarFichaRegistrada` escribía «Nueva ficha registrada» en
  el localStorage del navegador del MONITORISTA, y el panel del espacio las
  leía del localStorage del OWNER. Como cada navegador tiene el suyo, nunca se
  cruzaban: el owner solo veía las fichas que él mismo registraba en su
  equipo. Además el destino estaba fijo a San Martín.

  La notificación nace aquí, en un trigger AFTER INSERT sobre
  fichas_monitoreo, y no en los 17 servicios que insertan fichas: así la
  reciben también las fichas de Cerro Verde, las de los demos y las que
  llegan por sincronización offline, en el programa de su proyecto.

  Un fallo al notificar NUNCA impide guardar la ficha: el cuerpo del trigger
  atrapa cualquier error y lo deja como WARNING.

  `leida` es del espacio, no de cada usuario (como era antes): la marca quien
  la lee en el panel y deja de contar para todos.

  ADITIVA: una tabla, una función y un trigger nuevos. Las notificaciones que
  hubiera en localStorage no se importan (decisión de la Fase 2).
*/

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_name = 'fichas_monitoreo' AND column_name = 'creado_por') THEN
    RAISE EXCEPTION 'Falta fichas_monitoreo.creado_por.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_name = 'proyectos' AND column_name = 'programa_id') THEN
    RAISE EXCEPTION 'Falta proyectos.programa_id. Aplica antes la tenencia por programa.';
  END IF;
  RAISE NOTICE 'Verificacion previa OK.';
END $$;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS notificaciones_espacio (
  id          uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  programa_id uuid         NOT NULL REFERENCES programas(id) ON DELETE CASCADE,
  titulo      varchar(200) NOT NULL,
  mensaje     text         NOT NULL,
  ficha_id    uuid         REFERENCES fichas_monitoreo(id) ON DELETE SET NULL,
  creada_por  uuid         REFERENCES usuarios(id) ON DELETE SET NULL,
  leida       boolean      NOT NULL DEFAULT FALSE,
  leida_por   uuid         REFERENCES usuarios(id) ON DELETE SET NULL,
  leida_en    timestamptz,
  created_at  timestamptz  NOT NULL DEFAULT now()
);
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS idx_notificaciones_espacio_programa
  ON notificaciones_espacio (programa_id, created_at DESC);
--> statement-breakpoint

COMMENT ON TABLE notificaciones_espacio IS
  'Avisos del panel de cada espacio (p. ej. ficha registrada). Los crea el trigger trg_notificar_ficha_registrada.';
--> statement-breakpoint

CREATE OR REPLACE FUNCTION fn_notificar_ficha_registrada()
RETURNS TRIGGER AS $$
DECLARE
  v_programa uuid;
  v_autor    text;
  v_agente   text;
BEGIN
  BEGIN
    SELECT programa_id INTO v_programa FROM proyectos WHERE id = NEW.proyecto_id;
    IF v_programa IS NULL THEN
      RETURN NEW; -- proyecto sin programa: no hay panel al que avisar
    END IF;

    SELECT NULLIF(btrim(coalesce(nombres, '') || ' ' || coalesce(apellidos, '')), '')
      INTO v_autor FROM usuarios WHERE id = NEW.creado_por;
    SELECT nombre INTO v_agente FROM agentes_monitoreo WHERE id = NEW.agente_id;

    INSERT INTO notificaciones_espacio (programa_id, titulo, mensaje, ficha_id, creada_por)
    VALUES (
      v_programa,
      'Nueva ficha registrada',
      coalesce(v_autor, 'Un monitorista') || ' registró una ficha de ' || coalesce(v_agente, 'monitoreo') || '.',
      NEW.id,
      NEW.creado_por
    );
  EXCEPTION WHEN OTHERS THEN
    -- Notificar es accesorio: la ficha se guarda igual.
    RAISE WARNING 'No se pudo notificar la ficha %: %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

DROP TRIGGER IF EXISTS trg_notificar_ficha_registrada ON fichas_monitoreo;
--> statement-breakpoint

CREATE TRIGGER trg_notificar_ficha_registrada
AFTER INSERT ON fichas_monitoreo
FOR EACH ROW EXECUTE FUNCTION fn_notificar_ficha_registrada();
