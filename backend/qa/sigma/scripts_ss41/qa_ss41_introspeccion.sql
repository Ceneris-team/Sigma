-- SS-41 · HT-24 · Verificación independiente de QA (no usa el verificador del dev).
-- Solo lectura salvo los INSERT negativos, que van en un bloque que se revierte.
-- Uso: psql -v ON_ERROR_STOP=1 -f qa_ss41_introspeccion.sql <base desechable>
\pset pager off

\echo '== CP-249 · organizaciones: columnas de plan, estado y configuración'
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'organizaciones'
ORDER BY ordinal_position;
SELECT conname, pg_get_constraintdef(oid) AS definicion
FROM pg_constraint WHERE conrelid = 'public.organizaciones'::regclass ORDER BY 1;
SELECT nombre, plan, estado, jsonb_typeof(configuracion) AS configuracion FROM organizaciones ORDER BY nombre;

\echo '== CP-252 · tablas con tenant_id y cuántas lo admiten vacío'
SELECT count(*) AS tablas_con_tenant,
       count(*) FILTER (WHERE c.is_nullable = 'YES') AS tenant_admite_nulo
FROM information_schema.columns c
JOIN information_schema.tables t USING (table_schema, table_name)
WHERE c.table_schema = 'public' AND c.column_name = 'tenant_id' AND t.table_type = 'BASE TABLE';

\echo '== CP-252 · tablas con programa_id o proyecto_id SIN tenant_id (deben ser 0)'
SELECT DISTINCT c.table_name
FROM information_schema.columns c
JOIN information_schema.tables t USING (table_schema, table_name)
WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
  AND c.column_name IN ('programa_id', 'proyecto_id')
  AND NOT EXISTS (SELECT 1 FROM information_schema.columns x
                  WHERE x.table_schema = 'public' AND x.table_name = c.table_name AND x.column_name = 'tenant_id')
ORDER BY 1;

\echo '== CP-253 · tablas con tenant_id sin índice cuya primera columna sea tenant_id (deben ser 0)'
SELECT c.relname AS tabla
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
WHERE c.relkind = 'r'
  AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.oid AND i.indkey[0] = a.attnum)
ORDER BY 1;

\echo '== CP-255 · columnas programa_id que admiten NULL (deben ser 0)'
SELECT c.table_name, c.is_nullable
FROM information_schema.columns c
JOIN information_schema.tables t USING (table_schema, table_name)
WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
  AND c.column_name = 'programa_id' AND c.is_nullable = 'YES'
ORDER BY 1;

\echo '== CP-254 · tenant_id sin clave foránea que lo ate a una organización (deben ser 0)'
SELECT c.relname AS tabla
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
WHERE c.relkind = 'r' AND c.relname <> 'organizaciones'
  AND NOT EXISTS (SELECT 1 FROM pg_constraint k
                  WHERE k.conrelid = c.oid AND k.contype = 'f' AND a.attnum = ANY (k.conkey))
ORDER BY 1;

\echo '== CP-254 · INSERT con tenant_id NULL y con tenant inexistente en cada tabla (se revierte)'
DROP TABLE IF EXISTS pg_temp.qa_ss41_insert;
CREATE TEMP TABLE qa_ss41_insert (tabla text, caso text, sqlstate text, mensaje text);
DO $$
DECLARE r record; v_state text; v_msg text;
BEGIN
  FOR r IN
    SELECT c.relname FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
    WHERE c.relkind = 'r' AND c.relname <> 'organizaciones' ORDER BY 1
  LOOP
    BEGIN
      EXECUTE format('INSERT INTO public.%I (tenant_id) VALUES (NULL)', r.relname);
      INSERT INTO qa_ss41_insert VALUES (r.relname, 'nulo', 'ACEPTADO', 'la fila entró');
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE, v_msg = MESSAGE_TEXT;
      INSERT INTO qa_ss41_insert VALUES (r.relname, 'nulo', v_state, v_msg);
    END;
  END LOOP;
END $$;
SELECT caso,
       count(*) AS tablas,
       count(*) FILTER (WHERE sqlstate = '23502' AND mensaje LIKE '%"tenant_id"%') AS rechazo_por_tenant_id,
       count(*) FILTER (WHERE sqlstate = 'ACEPTADO') AS aceptadas
FROM qa_ss41_insert GROUP BY caso;
SELECT tabla, sqlstate, left(mensaje, 120) AS mensaje
FROM qa_ss41_insert WHERE NOT (sqlstate = '23502' AND mensaje LIKE '%"tenant_id"%') ORDER BY 1;

\echo '== CP-257 · pertenencia: filas hijas con tenant distinto al de su padre, por cada FK simple'
DROP TABLE IF EXISTS pg_temp.qa_ss41_cruces;
CREATE TEMP TABLE qa_ss41_cruces (fk text, hijo text, padre text, incluye_tenant boolean, cruces bigint);
DO $$
DECLARE r record; n bigint;
BEGIN
  FOR r IN
    SELECT k.conname, ch.relname AS hijo, pa.relname AS padre,
           (SELECT attname FROM pg_attribute WHERE attrelid = k.conrelid AND attnum = k.conkey[1]) AS col_hijo,
           (SELECT attname FROM pg_attribute WHERE attrelid = k.confrelid AND attnum = k.confkey[1]) AS col_padre,
           EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = k.conrelid AND attname = 'tenant_id'
                   AND attnum = ANY (k.conkey)) AS incluye_tenant
    FROM pg_constraint k
    JOIN pg_class ch ON ch.oid = k.conrelid
    JOIN pg_class pa ON pa.oid = k.confrelid
    JOIN pg_namespace n ON n.oid = ch.relnamespace AND n.nspname = 'public'
    WHERE k.contype = 'f' AND pa.relname <> 'organizaciones'
      AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = k.conrelid AND attname = 'tenant_id' AND NOT attisdropped)
      AND EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = k.confrelid AND attname = 'tenant_id' AND NOT attisdropped)
  LOOP
    EXECUTE format('SELECT count(*) FROM public.%I h JOIN public.%I p ON p.%I = h.%I WHERE h.tenant_id <> p.tenant_id',
                   r.hijo, r.padre, r.col_padre, r.col_hijo) INTO n;
    INSERT INTO qa_ss41_cruces VALUES (r.conname, r.hijo, r.padre, r.incluye_tenant, n);
  END LOOP;
END $$;
SELECT count(*) AS relaciones_entre_tablas_tenant,
       count(*) FILTER (WHERE incluye_tenant) AS exigen_misma_organizacion_por_fk,
       sum(cruces) AS filas_cruzadas
FROM qa_ss41_cruces;
SELECT fk, hijo, padre, cruces FROM qa_ss41_cruces WHERE cruces > 0 ORDER BY 1;
\echo '-- relaciones entre tablas tenant cuya FK no incluye tenant_id (las protege el trigger de HT-20 o no)'
SELECT fk, hijo, padre FROM qa_ss41_cruces WHERE NOT incluye_tenant ORDER BY 1;

\echo '== CP-250/257 · filas por organización'
SELECT o.nombre,
  (SELECT count(*) FROM proyectos p WHERE p.tenant_id = o.id) AS proyectos,
  (SELECT count(*) FROM personal p WHERE p.tenant_id = o.id) AS personal,
  (SELECT count(*) FROM equipos e WHERE e.tenant_id = o.id) AS equipos
FROM organizaciones o ORDER BY 1;

\echo '== CP-256 · UPDATE cruzado: cada FK simple sin tenant_id apuntada a un padre de otra organización (se revierte)'
DROP TABLE IF EXISTS qa_ss41_update;
CREATE TEMP TABLE qa_ss41_update (fk text, hijo text, padre text, resultado text, mensaje text);
DO $$
DECLARE r record; v_hijo text; v_padre text; v_state text; v_msg text;
BEGIN
  FOR r IN SELECT fk, hijo, padre FROM qa_ss41_cruces WHERE NOT incluye_tenant ORDER BY 1 LOOP
    DECLARE c_hijo text; c_padre text;
    BEGIN
      SELECT (SELECT attname FROM pg_attribute WHERE attrelid = k.conrelid AND attnum = k.conkey[1]),
             (SELECT attname FROM pg_attribute WHERE attrelid = k.confrelid AND attnum = k.confkey[1])
        INTO c_hijo, c_padre FROM pg_constraint k WHERE k.conname = r.fk AND k.conrelid = ('public.' || r.hijo)::regclass;
      EXECUTE format('SELECT h.ctid::text, p.%I::text FROM public.%I h, public.%I p WHERE h.tenant_id <> p.tenant_id LIMIT 1',
                     c_padre, r.hijo, r.padre) INTO v_hijo, v_padre;
      IF v_hijo IS NULL THEN
        INSERT INTO qa_ss41_update VALUES (r.fk, r.hijo, r.padre, 'SIN DATOS', NULL);
        CONTINUE;
      END IF;
      BEGIN
        EXECUTE format('UPDATE public.%I SET %I = %L WHERE ctid = %L::tid', r.hijo, c_hijo, v_padre, v_hijo);
        RAISE EXCEPTION USING ERRCODE = 'QA001', MESSAGE = 'ACEPTADO';
      EXCEPTION WHEN OTHERS THEN
        GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE, v_msg = MESSAGE_TEXT;
        INSERT INTO qa_ss41_update VALUES (r.fk, r.hijo, r.padre,
          CASE WHEN v_state = 'QA001' THEN 'ACEPTADO' ELSE 'RECHAZADO ' || v_state END, left(v_msg, 110));
      END;
    END;
  END LOOP;
END $$;
SELECT split_part(resultado, ' ', 1) AS resultado, count(*) FROM qa_ss41_update GROUP BY 1 ORDER BY 1;
SELECT fk, resultado, mensaje FROM qa_ss41_update WHERE resultado <> 'SIN DATOS' ORDER BY resultado, fk;
