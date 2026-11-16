-- SIG-844 · HT-14 · prueba de la migración 0126 (retest de DEF-HT20-01). Todo dentro de una transacción con ROLLBACK.
\set ON_ERROR_STOP off
\pset format unaligned
\pset tuples_only on
BEGIN;
CREATE TEMP TABLE resultado(id text, prueba text, esperado text, obtenido text, ok boolean);
SELECT set_config('qa.sm',  (SELECT id::text FROM programas WHERE codigo='SM'), true);
SELECT set_config('qa.min', (SELECT id::text FROM programas WHERE codigo='MINSUR'), true);

-- T1: ningún tenant_id nulo ni distinto del dueño del programa en las 6 tablas
INSERT INTO resultado
SELECT 'T1', 'tenant_id nulo o distinto del dueño del programa (6 tablas)', '0',
  (SELECT sum(c)::text FROM (
    SELECT count(*) c FROM gas_archivos_originales t JOIN programas p ON p.id=t.programa_id WHERE t.tenant_id IS NULL OR t.tenant_id<>p.tenant_id
    UNION ALL SELECT count(*) FROM retencion_politicas t JOIN programas p ON p.id=t.programa_id WHERE t.tenant_id IS NULL OR t.tenant_id<>p.tenant_id
    UNION ALL SELECT count(*) FROM retencion_bloqueos t JOIN programas p ON p.id=t.programa_id WHERE t.tenant_id IS NULL OR t.tenant_id<>p.tenant_id
    UNION ALL SELECT count(*) FROM retencion_recursos t JOIN programas p ON p.id=t.programa_id WHERE t.tenant_id IS NULL OR t.tenant_id<>p.tenant_id
    UNION ALL SELECT count(*) FROM retencion_ejecuciones t JOIN programas p ON p.id=t.programa_id WHERE t.tenant_id IS NULL OR t.tenant_id<>p.tenant_id
    UNION ALL SELECT count(*) FROM retencion_archivos_pendientes t JOIN programas p ON p.id=t.programa_id WHERE t.tenant_id IS NULL OR t.tenant_id<>p.tenant_id
  ) x), false;

-- T2: el trigger asigna el tenant (insert sin tenant_id)
DO $$
DECLARE t uuid;
BEGIN
  INSERT INTO retencion_recursos(id, programa_id, tipo, fuente, recurso_id, nombre, fecha_base)
    VALUES ('00000000-0000-4000-8000-0000000000a1', current_setting('qa.sm')::uuid, 'fichas', 'fichas_monitoreo', gen_random_uuid(), 'QA SIG-844 T2', now())
    RETURNING tenant_id INTO t;
  INSERT INTO resultado VALUES ('T2', 'insert sin tenant_id: el trigger copia el dueño del programa (SM)', current_setting('qa.sm'), t::text, false);
  DELETE FROM retencion_recursos WHERE id='00000000-0000-4000-8000-0000000000a1';
END $$;

-- T3: el defecto original: original de SM enlazado a una importación de MINSUR debe ser rechazado
DO $$
DECLARE imp uuid; msg text := 'SIN ERROR (la base lo acepto)'; cod text := '-';
BEGIN
  SELECT id INTO imp FROM gas_importaciones WHERE programa_id = current_setting('qa.min')::uuid LIMIT 1;
  BEGIN
    INSERT INTO gas_archivos_originales(id, programa_id, importacion_id, nombre_archivo, tipo_mime, contenido, sha256, tamano_bytes)
      VALUES (gen_random_uuid(), current_setting('qa.sm')::uuid, imp, 'qa-cruce.csv', 'text/csv', 'x'::bytea, repeat('a',64), 1);
  EXCEPTION WHEN OTHERS THEN msg := SQLERRM; cod := SQLSTATE;
  END;
  INSERT INTO resultado VALUES ('T3', 'original de SM enlazado a importacion de MINSUR (DEF-HT20-01)', 'rechazado', cod || ' | ' || left(msg, 110), cod <> '-');
END $$;

-- T4: tenant explícito ajeno al programa
DO $$
DECLARE msg text := 'SIN ERROR (la base lo acepto)'; cod text := '-';
BEGIN
  BEGIN
    INSERT INTO retencion_recursos(programa_id, tenant_id, tipo, fuente, recurso_id, nombre, fecha_base)
      VALUES (current_setting('qa.sm')::uuid, current_setting('qa.min')::uuid, 'fichas', 'fichas_monitoreo', gen_random_uuid(), 'QA T4', now());
  EXCEPTION WHEN OTHERS THEN msg := SQLERRM; cod := SQLSTATE;
  END;
  INSERT INTO resultado VALUES ('T4', 'recurso de SM con tenant_id de MINSUR escrito a mano', 'rechazado', cod || ' | ' || left(msg, 110), cod <> '-');
END $$;

-- T5: pendiente de SM que apunta a un recurso de MINSUR
DO $$
DECLARE rec uuid; msg text := 'SIN ERROR (la base lo acepto)'; cod text := '-';
BEGIN
  SELECT id INTO rec FROM retencion_recursos WHERE programa_id = current_setting('qa.min')::uuid LIMIT 1;
  BEGIN
    INSERT INTO retencion_archivos_pendientes(recurso_registro_id, programa_id, url)
      VALUES (rec, current_setting('qa.sm')::uuid, 'qa://t5');
  EXCEPTION WHEN OTHERS THEN msg := SQLERRM; cod := SQLSTATE;
  END;
  INSERT INTO resultado VALUES ('T5', 'pendiente de SM apuntando a un recurso de MINSUR', 'rechazado', cod || ' | ' || left(msg, 110), cod <> '-');
END $$;

-- T6: no se puede cambiar el tenant de una fila existente
DO $$
DECLARE msg text := 'SIN ERROR (la base lo acepto)'; cod text := '-';
BEGIN
  BEGIN
    UPDATE retencion_recursos SET tenant_id = current_setting('qa.sm')::uuid WHERE id = (SELECT id FROM retencion_recursos WHERE programa_id = current_setting('qa.min')::uuid LIMIT 1);
  EXCEPTION WHEN OTHERS THEN msg := SQLERRM; cod := SQLSTATE;
  END;
  INSERT INTO resultado VALUES ('T6', 'mover una fila de MINSUR a SM cambiando tenant_id', 'rechazado', cod || ' | ' || left(msg, 110), cod <> '-');
END $$;

-- T7: control positivo, un original de MINSUR con importación de MINSUR sí se guarda
DO $$
DECLARE imp uuid; msg text := 'guardado'; cod text := '-';
BEGIN
  SELECT id INTO imp FROM gas_importaciones WHERE programa_id = current_setting('qa.min')::uuid LIMIT 1;
  BEGIN
    INSERT INTO gas_archivos_originales(id, programa_id, importacion_id, nombre_archivo, tipo_mime, contenido, sha256, tamano_bytes)
      VALUES (gen_random_uuid(), current_setting('qa.min')::uuid, imp, 'qa-ok.csv', 'text/csv', 'x'::bytea, repeat('b',64), 1);
  EXCEPTION WHEN OTHERS THEN msg := SQLERRM; cod := SQLSTATE;
  END;
  INSERT INTO resultado VALUES ('T7', 'control positivo: original y importacion de MINSUR', 'guardado', CASE WHEN cod='-' THEN 'guardado' ELSE cod || ' | ' || left(msg,110) END, cod = '-');
END $$;

-- T8: original sin importación (importacion_id NULL) también se guarda (ON DELETE SET NULL)
DO $$
DECLARE msg text := 'guardado'; cod text := '-';
BEGIN
  BEGIN
    INSERT INTO gas_archivos_originales(id, programa_id, importacion_id, nombre_archivo, tipo_mime, contenido, sha256, tamano_bytes)
      VALUES (gen_random_uuid(), current_setting('qa.sm')::uuid, NULL, 'qa-sinimp.csv', 'text/csv', 'x'::bytea, repeat('c',64), 1);
  EXCEPTION WHEN OTHERS THEN msg := SQLERRM; cod := SQLSTATE;
  END;
  INSERT INTO resultado VALUES ('T8', 'control positivo: original sin importacion (NULL)', 'guardado', CASE WHEN cod='-' THEN 'guardado' ELSE cod || ' | ' || left(msg,110) END, cod = '-');
END $$;

UPDATE resultado SET ok = (obtenido = esperado) WHERE id IN ('T1','T2');
\echo ===== RESULTADO SIG-844 / retest DEF-HT20-01 =====
SELECT id || ' | ' || CASE WHEN ok THEN 'OK   ' ELSE 'FALLA' END || ' | ' || prueba || ' | esperado: ' || esperado || ' | obtenido: ' || obtenido FROM resultado ORDER BY id;
ROLLBACK;
\echo (todo revertido: ROLLBACK)
