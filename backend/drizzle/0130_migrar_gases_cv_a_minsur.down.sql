-- Revierte 0130_migrar_gases_cv_a_minsur.sql (HU-34 · SIG-299).
--
-- Devuelve a CV cada fila desde gas_migracion_espacio.fila_origen (con su id
-- original) y borra de MINSUR solo lo que la migración creó ("copiada"). Lo
-- "fusionado" y lo "conservado" ya era de MINSUR y se queda.
--
-- Límite: el binario de gas_archivos_originales no se guardó en la
-- trazabilidad. Se recupera desde la copia de MINSUR antes de borrarla; si
-- alguien eliminó esa importación en MINSUR, ese original no vuelve y el DO
-- avisa cuántos.
DO $revertir$
DECLARE
  cv uuid;
  mn uuid;
  sin_binario integer;
BEGIN
  IF to_regclass('public.gas_migracion_espacio') IS NULL THEN
    RAISE NOTICE 'No existe gas_migracion_espacio: nada que revertir.';
    RETURN;
  END IF;
  SELECT id INTO cv FROM programas WHERE codigo = 'CV';
  SELECT id INTO mn FROM programas WHERE codigo = 'MINSUR';

  IF cv IS NOT NULL AND EXISTS (SELECT 1 FROM gas_migracion_espacio) THEN
    INSERT INTO gas_importaciones
    SELECT (jsonb_populate_record(NULL::gas_importaciones, fila_origen)).*
      FROM gas_migracion_espacio WHERE tabla = 'gas_importaciones'
    ON CONFLICT DO NOTHING;

    INSERT INTO gas_lecturas
    SELECT (jsonb_populate_record(NULL::gas_lecturas, fila_origen)).*
      FROM gas_migracion_espacio WHERE tabla = 'gas_lecturas'
    ON CONFLICT DO NOTHING;

    INSERT INTO gas_lectura_fuentes
    SELECT (jsonb_populate_record(NULL::gas_lectura_fuentes, fila_origen)).*
      FROM gas_migracion_espacio WHERE tabla = 'gas_lectura_fuentes'
    ON CONFLICT DO NOTHING;

    -- contenido es NOT NULL: el binario se toma de la copia de MINSUR.
    INSERT INTO gas_archivos_originales
    SELECT (jsonb_populate_record(NULL::gas_archivos_originales,
              t.fila_origen || jsonb_build_object('contenido', '\x' || encode(c.contenido, 'hex')))).*
      FROM gas_migracion_espacio t
      JOIN gas_archivos_originales c ON c.id::text = t.id_destino
     WHERE t.tabla = 'gas_archivos_originales'
    ON CONFLICT DO NOTHING;

    SELECT count(*) INTO sin_binario FROM gas_migracion_espacio t
     WHERE t.tabla = 'gas_archivos_originales'
       AND NOT EXISTS (SELECT 1 FROM gas_archivos_originales o WHERE o.id::text = t.id_origen);
    IF sin_binario > 0 THEN
      RAISE WARNING '% original(es) de CV no se restauran: su copia en MINSUR ya no existe.', sin_binario;
    END IF;

    INSERT INTO gas_umbrales SELECT (jsonb_populate_record(NULL::gas_umbrales, fila_origen)).*
      FROM gas_migracion_espacio WHERE tabla = 'gas_umbrales' ON CONFLICT DO NOTHING;
    INSERT INTO gas_detectores SELECT (jsonb_populate_record(NULL::gas_detectores, fila_origen)).*
      FROM gas_migracion_espacio WHERE tabla = 'gas_detectores' ON CONFLICT DO NOTHING;
    INSERT INTO gas_registro_seguridad SELECT (jsonb_populate_record(NULL::gas_registro_seguridad, fila_origen)).*
      FROM gas_migracion_espacio WHERE tabla = 'gas_registro_seguridad' ON CONFLICT DO NOTHING;
    INSERT INTO gas_justificaciones SELECT (jsonb_populate_record(NULL::gas_justificaciones, fila_origen)).*
      FROM gas_migracion_espacio WHERE tabla = 'gas_justificaciones' ON CONFLICT DO NOTHING;
    INSERT INTO gas_alarma_justificaciones SELECT (jsonb_populate_record(NULL::gas_alarma_justificaciones, fila_origen)).*
      FROM gas_migracion_espacio WHERE tabla = 'gas_alarma_justificaciones' ON CONFLICT DO NOTHING;
    INSERT INTO gas_analisis_ia SELECT (jsonb_populate_record(NULL::gas_analisis_ia, fila_origen)).*
      FROM gas_migracion_espacio WHERE tabla = 'gas_analisis_ia' ON CONFLICT DO NOTHING;

    -- Las FK compuestas de tenant no propagan CASCADE. Retirar primero las
    -- fuentes creadas para importaciones/lecturas copiadas, incluso cuando
    -- la lectura se fusionó con una ya existente en MINSUR.
    DELETE FROM gas_lectura_fuentes f USING gas_migracion_espacio t
     WHERE t.accion = 'copiada'
       AND ((t.tabla = 'gas_importaciones' AND f.importacion_id::text = t.id_destino)
         OR (t.tabla = 'gas_lecturas' AND f.lectura_id::text = t.id_destino));
    -- Fuera de MINSUR únicamente lo que creó la migración.
    DELETE FROM gas_archivos_originales a USING gas_migracion_espacio t
     WHERE t.tabla = 'gas_archivos_originales' AND t.accion = 'copiada' AND a.id::text = t.id_destino;
    DELETE FROM gas_lecturas l USING gas_migracion_espacio t
     WHERE t.tabla = 'gas_lecturas' AND t.accion = 'copiada' AND l.id::text = t.id_destino;
    DELETE FROM gas_importaciones i USING gas_migracion_espacio t
     WHERE t.tabla = 'gas_importaciones' AND t.accion = 'copiada' AND i.id::text = t.id_destino;
    DELETE FROM gas_umbrales x USING gas_migracion_espacio t
     WHERE t.tabla = 'gas_umbrales' AND t.accion = 'copiada' AND x.id::text = t.id_destino;
    DELETE FROM gas_detectores x USING gas_migracion_espacio t
     WHERE t.tabla = 'gas_detectores' AND t.accion = 'copiada' AND x.id::text = t.id_destino;
    DELETE FROM gas_registro_seguridad x USING gas_migracion_espacio t
     WHERE t.tabla = 'gas_registro_seguridad' AND t.accion = 'copiada' AND x.id::text = t.id_destino;
    DELETE FROM gas_justificaciones x USING gas_migracion_espacio t
     WHERE t.tabla = 'gas_justificaciones' AND t.accion = 'copiada' AND x.id::text = t.id_destino;
    DELETE FROM gas_alarma_justificaciones x USING gas_migracion_espacio t
     WHERE t.tabla = 'gas_alarma_justificaciones' AND t.accion = 'copiada' AND x.id::text = t.id_destino;
    DELETE FROM gas_analisis_ia x USING gas_migracion_espacio t
     WHERE t.tabla = 'gas_analisis_ia' AND t.accion = 'copiada' AND x.id::text = t.id_destino;
  END IF;

  DROP TABLE gas_migracion_espacio;
END $revertir$;
