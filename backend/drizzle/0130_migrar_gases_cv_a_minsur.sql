/*
  HU-34 · SIG-299: los datos de gases de la copia de Cerro Verde pasan a Minsur.

  El módulo de gases se construyó dentro del espacio CV antes de que existiera
  MINSUR (importaciones del 22/09/2026). Esos datos son de Minsur: detectores
  Blackline de Minsur importados en la copia. Desde 0112 el módulo está apagado
  en CV, así que esas filas quedaban en el tenant de Cerro Verde sin que nadie
  las viera, y Minsur no tenía su historia completa.

  Qué hace, en un solo bloque (todo o nada):
  - Copia a MINSUR cada fila de las diez tablas gas_* de CV, con id nuevo y el
    tenant de MINSUR. No se hace UPDATE de programa_id: las claves compuestas
    (importacion_id, tenant_id) no tienen ON UPDATE CASCADE y el trigger
    ht20_tenant cambiaría el tenant del padre antes que el de los hijos.
  - No duplica lo que MINSUR ya tiene:
      * lectura con el mismo hash → "fusionada": no se copia; la importación
        migrada queda como una fuente más de la lectura de MINSUR
        (gas_lectura_fuentes), igual que al importar dos veces el mismo dato.
      * umbral, detector, registro de jornada, justificación, alarma
        justificada o análisis IA con la misma clave única → "conservada":
        manda lo de MINSUR, que es lo que se configuró en su espacio.
  - Anota cada fila de origen en gas_migracion_espacio (fila completa en
    jsonb, id de origen y de destino, acción). Esa tabla es la trazabilidad de
    la migración y lo que usa 0130_...down.sql para revertirla.
  - Borra de CV las filas ya trasladadas.

  Sin CV o sin MINSUR (base vacía, CI) o sin datos de gases en CV, no hace nada.
  Una segunda pasada tampoco: CV ya no tiene filas de gases.

  gas_archivos_originales tiene retención legal: si un original de CV está
  bajo legal hold, el borrado falla y la migración entera se revierte. Hay que
  levantar el bloqueo o decidir antes qué hacer con ese archivo.
*/
CREATE TABLE IF NOT EXISTS gas_migracion_espacio (
  id            bigserial    PRIMARY KEY,
  lote          uuid         NOT NULL,
  tabla         varchar(60)  NOT NULL,
  id_origen     text         NOT NULL,
  id_destino    text,
  accion        varchar(20)  NOT NULL CHECK (accion IN ('copiada', 'fusionada', 'conservada')),
  programa_origen  varchar(20) NOT NULL,
  programa_destino varchar(20) NOT NULL,
  fila_origen   jsonb        NOT NULL,
  migrado_en    timestamptz  NOT NULL DEFAULT now(),
  tenant_id     uuid         NOT NULL REFERENCES organizaciones(id) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_gas_migracion_espacio_tenant ON gas_migracion_espacio (tenant_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_gas_migracion_espacio_lote ON gas_migracion_espacio (lote, tabla);
--> statement-breakpoint
COMMENT ON TABLE gas_migracion_espacio IS
  'HU-34: trazabilidad de los datos de gases trasladados entre espacios (CV -> MINSUR). Una fila por fila de origen; fila_origen permite revertir.';
--> statement-breakpoint
COMMENT ON COLUMN gas_migracion_espacio.accion IS
  'copiada: se creo en destino con id_destino. fusionada: la lectura ya existia en destino (mismo hash). conservada: el destino ya tenia esa clave y se mantuvo.';
--> statement-breakpoint
-- HT-21: misma política que 0127 y, si existe el rol, la de 0128.
ALTER TABLE gas_migracion_espacio ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_aislamiento ON gas_migracion_espacio;
--> statement-breakpoint
CREATE POLICY tenant_aislamiento ON gas_migracion_espacio AS PERMISSIVE FOR ALL TO PUBLIC
  USING (sigma_tenant_permitido(tenant_id))
  WITH CHECK (sigma_tenant_permitido(tenant_id));
--> statement-breakpoint
DO $plataforma$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sigma_plataforma') THEN
    EXECUTE 'DROP POLICY IF EXISTS plataforma_total ON gas_migracion_espacio';
    EXECUTE 'CREATE POLICY plataforma_total ON gas_migracion_espacio AS PERMISSIVE FOR ALL TO sigma_plataforma USING (true) WITH CHECK (true)';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON gas_migracion_espacio TO sigma_plataforma';
    EXECUTE 'GRANT USAGE, SELECT, UPDATE ON SEQUENCE gas_migracion_espacio_id_seq TO sigma_plataforma';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sigma_app') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON gas_migracion_espacio TO sigma_app';
    EXECUTE 'GRANT USAGE, SELECT, UPDATE ON SEQUENCE gas_migracion_espacio_id_seq TO sigma_app';
  END IF;
END $plataforma$;
--> statement-breakpoint
DO $migrar$
DECLARE
  cv     uuid;
  mn     uuid;
  v_lote uuid := gen_random_uuid();
  hay    integer;
  n      integer;
BEGIN
  SELECT id INTO cv FROM programas WHERE codigo = 'CV';
  SELECT id INTO mn FROM programas WHERE codigo = 'MINSUR';
  IF cv IS NULL OR mn IS NULL THEN
    RAISE NOTICE 'HU-34: no existen CV y MINSUR a la vez; nada que migrar.';
    RETURN;
  END IF;

  SELECT (SELECT count(*) FROM gas_importaciones WHERE programa_id = cv)
       + (SELECT count(*) FROM gas_lecturas WHERE programa_id = cv)
       + (SELECT count(*) FROM gas_umbrales WHERE programa_id = cv)
       + (SELECT count(*) FROM gas_detectores WHERE programa_id = cv)
       + (SELECT count(*) FROM gas_registro_seguridad WHERE programa_id = cv)
       + (SELECT count(*) FROM gas_justificaciones WHERE programa_id = cv)
       + (SELECT count(*) FROM gas_alarma_justificaciones WHERE programa_id = cv)
       + (SELECT count(*) FROM gas_analisis_ia WHERE programa_id = cv)
       + (SELECT count(*) FROM gas_archivos_originales WHERE programa_id = cv)
    INTO hay;
  IF hay = 0 THEN
    RAISE NOTICE 'HU-34: CV no tiene datos de gases; nada que migrar.';
    RETURN;
  END IF;

  -- ── Importaciones: siempre se copian; son la historia de qué se cargó ──
  DROP TABLE IF EXISTS pg_temp.mig_imp;
  CREATE TEMP TABLE mig_imp ON COMMIT DROP AS
    SELECT id AS origen, gen_random_uuid() AS destino FROM gas_importaciones WHERE programa_id = cv;

  INSERT INTO gas_importaciones (id, programa_id, nombre_archivo, filas_total, filas_importadas,
      filas_duplicadas, filas_omitidas, desde, hasta, creado_por, created_at, origen,
      jornada_horas, tipo_export, tenant_id)
  SELECT m.destino, mn, i.nombre_archivo, i.filas_total, i.filas_importadas,
      i.filas_duplicadas, i.filas_omitidas, i.desde, i.hasta, i.creado_por, i.created_at, i.origen,
      i.jornada_horas, i.tipo_export, mn
    FROM gas_importaciones i JOIN mig_imp m ON m.origen = i.id;

  INSERT INTO gas_migracion_espacio (lote, tabla, id_origen, id_destino, accion, programa_origen, programa_destino, fila_origen, tenant_id)
  SELECT v_lote, 'gas_importaciones', i.id::text, m.destino::text, 'copiada', 'CV', 'MINSUR', to_jsonb(i), mn
    FROM gas_importaciones i JOIN mig_imp m ON m.origen = i.id;

  -- ── Lecturas: las que MINSUR ya tiene (mismo hash) se fusionan ─────────
  DROP TABLE IF EXISTS pg_temp.mig_lec;
  CREATE TEMP TABLE mig_lec ON COMMIT DROP AS
    SELECT l.id AS origen,
           COALESCE(d.id, nextval(pg_get_serial_sequence('gas_lecturas', 'id'))) AS destino,
           d.id IS NOT NULL AS fusionada
      FROM gas_lecturas l
      LEFT JOIN gas_lecturas d ON d.programa_id = mn AND d.hash = l.hash
     WHERE l.programa_id = cv;

  INSERT INTO gas_lecturas (id, programa_id, importacion_id, gas, equipo, usuario, organizacion, grupo,
      zona, fecha_local, zona_horaria, modo, bomba, valor, unidad, longitud, latitud, hash, origen,
      evento, es_prueba, stel_equipo, twa_equipo, eventos, tenant_id)
  SELECT m.destino, mn, mi.destino, l.gas, l.equipo, l.usuario, l.organizacion, l.grupo,
      l.zona, l.fecha_local, l.zona_horaria, l.modo, l.bomba, l.valor, l.unidad, l.longitud, l.latitud, l.hash, l.origen,
      l.evento, l.es_prueba, l.stel_equipo, l.twa_equipo, l.eventos, mn
    FROM gas_lecturas l
    JOIN mig_lec m ON m.origen = l.id AND NOT m.fusionada
    LEFT JOIN mig_imp mi ON mi.origen = l.importacion_id;

  INSERT INTO gas_migracion_espacio (lote, tabla, id_origen, id_destino, accion, programa_origen, programa_destino, fila_origen, tenant_id)
  SELECT v_lote, 'gas_lecturas', l.id::text, m.destino::text,
         CASE WHEN m.fusionada THEN 'fusionada' ELSE 'copiada' END, 'CV', 'MINSUR', to_jsonb(l), mn
    FROM gas_lecturas l JOIN mig_lec m ON m.origen = l.id;

  -- Fuentes: las de CV, más la importación propia de cada lectura, para que
  -- una lectura fusionada recuerde que también llegó en el archivo de CV.
  INSERT INTO gas_migracion_espacio (lote, tabla, id_origen, id_destino, accion, programa_origen, programa_destino, fila_origen, tenant_id)
  SELECT v_lote, 'gas_lectura_fuentes', f.lectura_id || '/' || f.importacion_id, m.destino || '/' || mi.destino,
         'copiada', 'CV', 'MINSUR', to_jsonb(f), mn
    FROM gas_lectura_fuentes f
    JOIN mig_lec m ON m.origen = f.lectura_id
    JOIN mig_imp mi ON mi.origen = f.importacion_id;

  INSERT INTO gas_lectura_fuentes (lectura_id, importacion_id, tenant_id)
  SELECT m.destino, mi.destino, mn
    FROM gas_lectura_fuentes f
    JOIN mig_lec m ON m.origen = f.lectura_id
    JOIN mig_imp mi ON mi.origen = f.importacion_id
  UNION
  SELECT m.destino, mi.destino, mn
    FROM gas_lecturas l
    JOIN mig_lec m ON m.origen = l.id
    JOIN mig_imp mi ON mi.origen = l.importacion_id
  ON CONFLICT DO NOTHING;

  -- ── Archivos originales: uno por importación ──────────────────────────
  DROP TABLE IF EXISTS pg_temp.mig_arc;
  CREATE TEMP TABLE mig_arc ON COMMIT DROP AS
    SELECT id AS origen, gen_random_uuid() AS destino FROM gas_archivos_originales WHERE programa_id = cv;

  INSERT INTO gas_archivos_originales (id, importacion_id, programa_id, nombre_archivo, tipo_mime,
      contenido, sha256, tamano_bytes, creado_por, created_at, tenant_id)
  SELECT m.destino, mi.destino, mn, a.nombre_archivo, a.tipo_mime,
      a.contenido, a.sha256, a.tamano_bytes, a.creado_por, a.created_at, mn
    FROM gas_archivos_originales a
    JOIN mig_arc m ON m.origen = a.id
    LEFT JOIN mig_imp mi ON mi.origen = a.importacion_id;

  -- El binario no se duplica en la trazabilidad: basta su sha256.
  INSERT INTO gas_migracion_espacio (lote, tabla, id_origen, id_destino, accion, programa_origen, programa_destino, fila_origen, tenant_id)
  SELECT v_lote, 'gas_archivos_originales', a.id::text, m.destino::text, 'copiada', 'CV', 'MINSUR',
         to_jsonb(a) - 'contenido', mn
    FROM gas_archivos_originales a JOIN mig_arc m ON m.origen = a.id;

  -- ── Configuración y registros con clave única: manda MINSUR ───────────
  -- Umbrales (programa_id, gas)
  INSERT INTO gas_migracion_espacio (lote, tabla, id_origen, id_destino, accion, programa_origen, programa_destino, fila_origen, tenant_id)
  SELECT v_lote, 'gas_umbrales', u.id::text, COALESCE(d.id, gen_random_uuid())::text,
         CASE WHEN d.id IS NULL THEN 'copiada' ELSE 'conservada' END, 'CV', 'MINSUR', to_jsonb(u), mn
    FROM gas_umbrales u
    LEFT JOIN gas_umbrales d ON d.programa_id = mn AND d.gas = u.gas
   WHERE u.programa_id = cv;

  INSERT INTO gas_umbrales (id, programa_id, gas, unidad, limite_inferior, limite_superior, stel, twa,
      umbral_cambio, updated_at, limite_inferior_equipo, limite_superior_equipo, stel_equipo, twa_equipo,
      sobre_limite_equipo, fuente_equipo, equipo_visto_en, evacuacion, holgura, fuente_norma,
      tolerancia_deriva, tenant_id)
  SELECT t.id_destino::uuid, mn, u.gas, u.unidad, u.limite_inferior, u.limite_superior, u.stel, u.twa,
      u.umbral_cambio, u.updated_at, u.limite_inferior_equipo, u.limite_superior_equipo, u.stel_equipo, u.twa_equipo,
      u.sobre_limite_equipo, u.fuente_equipo, u.equipo_visto_en, u.evacuacion, u.holgura, u.fuente_norma,
      u.tolerancia_deriva, mn
    FROM gas_umbrales u
    JOIN gas_migracion_espacio t ON t.lote = v_lote AND t.tabla = 'gas_umbrales' AND t.id_origen = u.id::text AND t.accion = 'copiada';

  -- Detectores (programa_id, lower(trim(serie)))
  INSERT INTO gas_migracion_espacio (lote, tabla, id_origen, id_destino, accion, programa_origen, programa_destino, fila_origen, tenant_id)
  SELECT v_lote, 'gas_detectores', x.id::text, COALESCE(d.id, gen_random_uuid())::text,
         CASE WHEN d.id IS NULL THEN 'copiada' ELSE 'conservada' END, 'CV', 'MINSUR', to_jsonb(x), mn
    FROM gas_detectores x
    LEFT JOIN gas_detectores d ON d.programa_id = mn AND lower(btrim(d.serie)) = lower(btrim(x.serie))
   WHERE x.programa_id = cv;

  INSERT INTO gas_detectores (id, programa_id, serie, marca, modelo, fecha_calibracion, fecha_vencimiento,
      ultimo_bump, ultima_calibracion_evento, created_at, updated_at, tenant_id)
  SELECT t.id_destino::uuid, mn, x.serie, x.marca, x.modelo, x.fecha_calibracion, x.fecha_vencimiento,
      x.ultimo_bump, x.ultima_calibracion_evento, x.created_at, x.updated_at, mn
    FROM gas_detectores x
    JOIN gas_migracion_espacio t ON t.lote = v_lote AND t.tabla = 'gas_detectores' AND t.id_origen = x.id::text AND t.accion = 'copiada';

  -- Registro de jornada (programa_id, equipo, fecha)
  INSERT INTO gas_migracion_espacio (lote, tabla, id_origen, id_destino, accion, programa_origen, programa_destino, fila_origen, tenant_id)
  SELECT v_lote, 'gas_registro_seguridad', x.id::text, COALESCE(d.id, gen_random_uuid())::text,
         CASE WHEN d.id IS NULL THEN 'copiada' ELSE 'conservada' END, 'CV', 'MINSUR', to_jsonb(x), mn
    FROM gas_registro_seguridad x
    LEFT JOIN gas_registro_seguridad d ON d.programa_id = mn AND d.equipo = x.equipo AND d.fecha = x.fecha
   WHERE x.programa_id = cv;

  INSERT INTO gas_registro_seguridad (id, programa_id, equipo, fecha, hora_inicio, hora_fin, acompanante,
      evacuacion, evacuacion_hora, comunicado_a, comunicacion_hora, observaciones, creado_por, updated_at,
      monitorista, estado, version, cerrado_en, tenant_id)
  SELECT t.id_destino::uuid, mn, x.equipo, x.fecha, x.hora_inicio, x.hora_fin, x.acompanante,
      x.evacuacion, x.evacuacion_hora, x.comunicado_a, x.comunicacion_hora, x.observaciones, x.creado_por, x.updated_at,
      x.monitorista, x.estado, x.version, x.cerrado_en, mn
    FROM gas_registro_seguridad x
    JOIN gas_migracion_espacio t ON t.lote = v_lote AND t.tabla = 'gas_registro_seguridad' AND t.id_origen = x.id::text AND t.accion = 'copiada';

  -- Justificaciones por hora (programa_id, equipo, gas, hora)
  INSERT INTO gas_migracion_espacio (lote, tabla, id_origen, id_destino, accion, programa_origen, programa_destino, fila_origen, tenant_id)
  SELECT v_lote, 'gas_justificaciones', x.id::text, COALESCE(d.id, gen_random_uuid())::text,
         CASE WHEN d.id IS NULL THEN 'copiada' ELSE 'conservada' END, 'CV', 'MINSUR', to_jsonb(x), mn
    FROM gas_justificaciones x
    LEFT JOIN gas_justificaciones d ON d.programa_id = mn AND d.equipo = x.equipo AND d.gas = x.gas AND d.hora = x.hora
   WHERE x.programa_id = cv;

  INSERT INTO gas_justificaciones (id, programa_id, equipo, gas, hora, texto, creado_por, updated_at, tenant_id)
  SELECT t.id_destino::uuid, mn, x.equipo, x.gas, x.hora, x.texto, x.creado_por, x.updated_at, mn
    FROM gas_justificaciones x
    JOIN gas_migracion_espacio t ON t.lote = v_lote AND t.tabla = 'gas_justificaciones' AND t.id_origen = x.id::text AND t.accion = 'copiada';

  -- Alarmas justificadas (programa_id, equipo, gas, nivel, sentido, inicio)
  INSERT INTO gas_migracion_espacio (lote, tabla, id_origen, id_destino, accion, programa_origen, programa_destino, fila_origen, tenant_id)
  SELECT v_lote, 'gas_alarma_justificaciones', x.id::text, COALESCE(d.id, gen_random_uuid())::text,
         CASE WHEN d.id IS NULL THEN 'copiada' ELSE 'conservada' END, 'CV', 'MINSUR', to_jsonb(x), mn
    FROM gas_alarma_justificaciones x
    LEFT JOIN gas_alarma_justificaciones d ON d.programa_id = mn AND d.equipo = x.equipo AND d.gas = x.gas
         AND d.nivel = x.nivel AND d.sentido = x.sentido AND d.inicio = x.inicio
   WHERE x.programa_id = cv;

  INSERT INTO gas_alarma_justificaciones (id, programa_id, equipo, gas, nivel, sentido, inicio, texto,
      creado_por, updated_at, tenant_id)
  SELECT t.id_destino::uuid, mn, x.equipo, x.gas, x.nivel, x.sentido, x.inicio, x.texto,
      x.creado_por, x.updated_at, mn
    FROM gas_alarma_justificaciones x
    JOIN gas_migracion_espacio t ON t.lote = v_lote AND t.tabla = 'gas_alarma_justificaciones' AND t.id_origen = x.id::text AND t.accion = 'copiada';

  -- Análisis IA (programa_id, equipo, gas, desde, hasta, jornada_horas)
  INSERT INTO gas_migracion_espacio (lote, tabla, id_origen, id_destino, accion, programa_origen, programa_destino, fila_origen, tenant_id)
  SELECT v_lote, 'gas_analisis_ia', x.id::text, COALESCE(d.id, gen_random_uuid())::text,
         CASE WHEN d.id IS NULL THEN 'copiada' ELSE 'conservada' END, 'CV', 'MINSUR', to_jsonb(x), mn
    FROM gas_analisis_ia x
    LEFT JOIN gas_analisis_ia d ON d.programa_id = mn AND d.equipo = x.equipo AND d.gas = x.gas
         AND d.desde = x.desde AND d.hasta = x.hasta AND d.jornada_horas = x.jornada_horas
   WHERE x.programa_id = cv;

  INSERT INTO gas_analisis_ia (id, programa_id, equipo, gas, desde, hasta, jornada_horas, hechos_hash,
      modelo, analisis, creado_por, created_at, tenant_id)
  SELECT t.id_destino::uuid, mn, x.equipo, x.gas, x.desde, x.hasta, x.jornada_horas, x.hechos_hash,
      x.modelo, x.analisis, x.creado_por, x.created_at, mn
    FROM gas_analisis_ia x
    JOIN gas_migracion_espacio t ON t.lote = v_lote AND t.tabla = 'gas_analisis_ia' AND t.id_origen = x.id::text AND t.accion = 'copiada';

  -- ── Fuera de CV ───────────────────────────────────────────────────────
  -- Primero lo que cuelga de las importaciones; el CASCADE de
  -- gas_importaciones se lleva lecturas y fuentes que quedaran.
  DELETE FROM gas_archivos_originales WHERE programa_id = cv;
  DELETE FROM gas_lectura_fuentes f USING gas_lecturas l WHERE l.id = f.lectura_id AND l.programa_id = cv;
  DELETE FROM gas_lecturas WHERE programa_id = cv;
  DELETE FROM gas_importaciones WHERE programa_id = cv;
  DELETE FROM gas_umbrales WHERE programa_id = cv;
  DELETE FROM gas_detectores WHERE programa_id = cv;
  DELETE FROM gas_registro_seguridad WHERE programa_id = cv;
  DELETE FROM gas_justificaciones WHERE programa_id = cv;
  DELETE FROM gas_alarma_justificaciones WHERE programa_id = cv;
  DELETE FROM gas_analisis_ia WHERE programa_id = cv;

  SELECT count(*) INTO n FROM gas_migracion_espacio WHERE gas_migracion_espacio.lote = v_lote;
  RAISE NOTICE 'HU-34: lote % · % filas de CV trasladadas a MINSUR (ver gas_migracion_espacio).', v_lote, n;
END $migrar$;
