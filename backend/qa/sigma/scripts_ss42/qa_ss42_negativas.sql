-- SS-42 · HT-25 · Pruebas negativas de QA sobre datos de dos tenants (CP-265, CP-266, CP-267).
-- Todo corre dentro de una transacción que termina en ROLLBACK: la base queda igual.
-- Requiere los tenants que siembra test:ht22 (A y B). Se ejecuta como superusuario de la
-- base desechable y cambia de rol con SET ROLE para evaluar RLS como sigma_app.
-- Uso: psql -v ON_ERROR_STOP=1 -v ta=<uuid A> -v tb=<uuid B> -f qa_ss42_negativas.sql <base>
\pset pager off
BEGIN;

CREATE TEMP TABLE qa_t (tabla text PRIMARY KEY, total bigint, de_a bigint, de_b bigint);
CREATE TEMP TABLE qa_r (caso text, tabla text, valor text);
GRANT ALL ON qa_t, qa_r TO PUBLIC;
SELECT set_config('qa.ta', :'ta', true), set_config('qa.tb', :'tb', true);

-- Conteos reales, como dueño (sin RLS).
DO $$
DECLARE r record; v_total bigint; v_a bigint; v_b bigint;
BEGIN
  FOR r IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
           JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
           WHERE c.relkind = 'r' ORDER BY 1 LOOP
    EXECUTE format('SELECT count(*), count(*) FILTER (WHERE tenant_id = $1), count(*) FILTER (WHERE tenant_id = $2) FROM public.%I', r.relname)
      INTO v_total, v_a, v_b USING current_setting('qa.ta')::uuid, current_setting('qa.tb')::uuid;
    INSERT INTO qa_t VALUES (r.relname, v_total, v_a, v_b);
  END LOOP;
END $$;
\echo '== Datos de partida (dueño, sin RLS)'
SELECT count(*) AS tablas, sum(total) AS filas, count(*) FILTER (WHERE total > 0) AS tablas_con_datos,
       sum(de_a) AS filas_a, sum(de_b) AS filas_b, count(*) FILTER (WHERE de_a > 0 AND de_b > 0) AS tablas_con_a_y_b
FROM qa_t;

-- ───────────────────────── CP-266 · sin contexto ─────────────────────────
SET LOCAL ROLE sigma_app;
SELECT set_config('app.tenant_id', '', true);
DO $$
DECLARE r record; v bigint; n bigint; st text;
BEGIN
  FOR r IN SELECT tabla FROM qa_t ORDER BY 1 LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', r.tabla) INTO v;
    INSERT INTO qa_r VALUES ('CP-266 select sin contexto', r.tabla, v::text);
    BEGIN
      EXECUTE format('UPDATE public.%I SET tenant_id = tenant_id', r.tabla); GET DIAGNOSTICS n = ROW_COUNT;
      INSERT INTO qa_r VALUES ('CP-266 update sin contexto', r.tabla, n::text);
    EXCEPTION WHEN insufficient_privilege THEN INSERT INTO qa_r VALUES ('CP-266 update sin contexto', r.tabla, '0 (42501 sin permiso)');
    END;
    BEGIN
      EXECUTE format('DELETE FROM public.%I', r.tabla); GET DIAGNOSTICS n = ROW_COUNT;
      INSERT INTO qa_r VALUES ('CP-266 delete sin contexto', r.tabla, n::text);
    EXCEPTION WHEN insufficient_privilege THEN INSERT INTO qa_r VALUES ('CP-266 delete sin contexto', r.tabla, '0 (42501 sin permiso)');
    END;
    BEGIN
      EXECUTE format('INSERT INTO public.%I (tenant_id) VALUES ($1)', r.tabla) USING current_setting('qa.ta')::uuid;
      INSERT INTO qa_r VALUES ('CP-266 insert sin contexto', r.tabla, 'ACEPTADO');
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE;
      INSERT INTO qa_r VALUES ('CP-266 insert sin contexto', r.tabla, st);
    END;
  END LOOP;
  SELECT count(*) INTO v FROM public.retencion_recursos_vivos;
  INSERT INTO qa_r VALUES ('CP-266 select sin contexto', 'vista retencion_recursos_vivos', v::text);
END $$;

-- ─────────────────── CP-266 · con el tenant A: solo lo suyo ───────────────────
SELECT set_config('app.tenant_id', :'ta', true);
DO $$
DECLARE r record; v bigint; ajenas bigint; n bigint; st text; tb uuid := current_setting('qa.tb')::uuid;
BEGIN
  FOR r IN SELECT tabla, de_a, de_b FROM qa_t ORDER BY 1 LOOP
    EXECUTE format('SELECT count(*), count(*) FILTER (WHERE tenant_id <> $1) FROM public.%I', r.tabla)
      INTO v, ajenas USING current_setting('qa.ta')::uuid;
    INSERT INTO qa_r VALUES ('CP-266 A ve', r.tabla, v || '/' || r.de_a || ' ajenas=' || ajenas);
    BEGIN
      EXECUTE format('UPDATE public.%I SET tenant_id = tenant_id WHERE tenant_id = $1', r.tabla) USING tb; GET DIAGNOSTICS n = ROW_COUNT;
      INSERT INTO qa_r VALUES ('CP-266 A update de B', r.tabla, n::text);
    EXCEPTION WHEN insufficient_privilege THEN INSERT INTO qa_r VALUES ('CP-266 A update de B', r.tabla, '0 (42501 sin permiso)');
    END;
    BEGIN
      EXECUTE format('DELETE FROM public.%I WHERE tenant_id = $1', r.tabla) USING tb; GET DIAGNOSTICS n = ROW_COUNT;
      INSERT INTO qa_r VALUES ('CP-266 A delete de B', r.tabla, n::text);
    EXCEPTION WHEN insufficient_privilege THEN INSERT INTO qa_r VALUES ('CP-266 A delete de B', r.tabla, '0 (42501 sin permiso)');
    END;
    BEGIN
      EXECUTE format('INSERT INTO public.%I (tenant_id) VALUES ($1)', r.tabla) USING tb;
      INSERT INTO qa_r VALUES ('CP-266 A insert en B', r.tabla, 'ACEPTADO');
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE;
      INSERT INTO qa_r VALUES ('CP-266 A insert en B', r.tabla, st);
    END;
    IF r.de_a > 0 THEN
      BEGIN
        EXECUTE format('UPDATE public.%I SET tenant_id = $1 WHERE ctid = (SELECT ctid FROM public.%I LIMIT 1)', r.tabla, r.tabla) USING tb;
        INSERT INTO qa_r VALUES ('CP-266 A mueve fila a B', r.tabla, 'ACEPTADO');
      EXCEPTION WHEN OTHERS THEN
        GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE;
        INSERT INTO qa_r VALUES ('CP-266 A mueve fila a B', r.tabla, st);
      END;
    END IF;
  END LOOP;
END $$;

-- ───────────────────── CP-267 · valores límite y escaladas ─────────────────────
DO $$
DECLARE v bigint; st text;
BEGIN
  PERFORM set_config('app.tenant_id', '00000000-0000-4000-8000-000000000000', true);
  SELECT count(*) INTO v FROM public.proyectos;
  INSERT INTO qa_r VALUES ('CP-267 tenant inexistente', 'proyectos', v::text);
  PERFORM set_config('app.tenant_id', '   ', true);
  BEGIN SELECT count(*) INTO v FROM public.proyectos; INSERT INTO qa_r VALUES ('CP-267 espacios', 'proyectos', v::text);
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE; INSERT INTO qa_r VALUES ('CP-267 espacios', 'proyectos', st); END;
  PERFORM set_config('app.tenant_id', 'no-es-uuid', true);
  BEGIN SELECT count(*) INTO v FROM public.proyectos; INSERT INTO qa_r VALUES ('CP-267 no UUID', 'proyectos', v::text);
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE; INSERT INTO qa_r VALUES ('CP-267 no UUID', 'proyectos', st); END;
  PERFORM set_config('app.tenant_id', current_setting('qa.ta') || ',' || current_setting('qa.tb'), true);
  BEGIN SELECT count(*) INTO v FROM public.proyectos; INSERT INTO qa_r VALUES ('CP-267 dos tenants', 'proyectos', v::text);
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE; INSERT INTO qa_r VALUES ('CP-267 dos tenants', 'proyectos', st); END;
  PERFORM set_config('app.tenant_id', '', true);
  BEGIN EXECUTE 'ALTER TABLE public.proyectos DISABLE ROW LEVEL SECURITY'; INSERT INTO qa_r VALUES ('CP-267 desactivar RLS', 'proyectos', 'ACEPTADO');
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE; INSERT INTO qa_r VALUES ('CP-267 desactivar RLS', 'proyectos', st); END;
  BEGIN EXECUTE 'DROP POLICY tenant_aislamiento ON public.proyectos'; INSERT INTO qa_r VALUES ('CP-267 borrar política', 'proyectos', 'ACEPTADO');
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE; INSERT INTO qa_r VALUES ('CP-267 borrar política', 'proyectos', st); END;
  BEGIN EXECUTE 'CREATE OR REPLACE FUNCTION public.sigma_tenant_permitido(uuid) RETURNS boolean LANGUAGE sql AS $f$ SELECT true $f$';
    INSERT INTO qa_r VALUES ('CP-267 reemplazar predicado', 'sigma_tenant_permitido', 'ACEPTADO');
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS st = RETURNED_SQLSTATE; INSERT INTO qa_r VALUES ('CP-267 reemplazar predicado', 'sigma_tenant_permitido', st); END;
  -- SET ROLE al dueño no se prueba aquí: PostgreSQL lo autoriza contra session_user (el
  -- superusuario de esta sesión). Se prueba con login real en qa_ss42_login_real.sql.
END $$;
-- Riesgo asumido en el ADR: sigma_app puede pasar a sigma_plataforma (solo lo hace comoPlataforma).
SET LOCAL ROLE sigma_plataforma;
INSERT INTO qa_r SELECT 'CP-267 SET ROLE sigma_plataforma (riesgo ADR)', 'proyectos', count(*)::text FROM public.proyectos;
RESET ROLE;

-- ──────── CP-265 · control negativo: dueño no superusuario, como producción (OBS-160 del dev) ────────
CREATE ROLE qa_ss42_dueno NOSUPERUSER NOBYPASSRLS NOLOGIN;
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT tabla FROM qa_t LOOP
    EXECUTE format('ALTER TABLE public.%I OWNER TO qa_ss42_dueno', r.tabla);
  END LOOP;
END $$;
GRANT USAGE ON SCHEMA public TO qa_ss42_dueno;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO qa_ss42_dueno;
SET LOCAL ROLE qa_ss42_dueno;
SELECT set_config('app.tenant_id', '', true);
DO $$
DECLARE r record; v bigint;
BEGIN
  FOR r IN SELECT tabla FROM qa_t LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', r.tabla) INTO v;
    INSERT INTO qa_r VALUES ('CP-265 dueño sin contexto', r.tabla, v::text);
  END LOOP;
END $$;
RESET ROLE;
-- Remedio que evalúa QA: FORCE ROW LEVEL SECURITY hace que el dueño también pase por RLS.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT tabla FROM qa_t LOOP
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', r.tabla);
  END LOOP;
END $$;
SET LOCAL ROLE qa_ss42_dueno;
DO $$
DECLARE r record; v bigint;
BEGIN
  FOR r IN SELECT tabla FROM qa_t LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', r.tabla) INTO v;
    INSERT INTO qa_r VALUES ('CP-265 dueño con FORCE sin contexto', r.tabla, v::text);
  END LOOP;
END $$;
RESET ROLE;

\echo '== Resumen por caso'
SELECT caso,
       count(*) AS tablas,
       CASE WHEN caso LIKE '%insert%' OR caso LIKE '%mueve%' THEN string_agg(DISTINCT valor, ', ')
            WHEN caso = 'CP-266 A ve' THEN count(*) FILTER (WHERE valor ~ '^(\d+)/\1 ajenas=0$')::text || ' iguales al real y sin ajenas'
            WHEN caso LIKE 'CP-267%' THEN string_agg(valor, ', ')
            ELSE 'suma=' || coalesce(sum(CASE WHEN valor ~ '^\d+$' THEN valor::bigint END),0) || coalesce(' · sin permiso=' || nullif(count(*) FILTER (WHERE valor LIKE '%42501%'),0), '') END AS resultado
FROM qa_r GROUP BY caso ORDER BY caso;
\echo '== CP-266 A ve: tablas donde no coincide (deben ser 0)'
SELECT * FROM qa_r WHERE caso = 'CP-266 A ve' AND valor !~ '^(\d+)/\1 ajenas=0$';
\echo '== CP-265: total que ve el dueño sin contexto frente al total real'
SELECT (SELECT sum(valor::bigint) FROM qa_r WHERE caso = 'CP-265 dueño sin contexto') AS dueno_ve,
       (SELECT sum(total) FROM qa_t) AS filas_reales,
       (SELECT sum(valor::bigint) FROM qa_r WHERE caso = 'CP-265 dueño con FORCE sin contexto') AS dueno_con_force_ve;
ROLLBACK;
\echo '== Transacción revertida: la base queda como estaba'
SELECT count(*) AS roles_qa_restantes FROM pg_roles WHERE rolname = 'qa_ss42_dueno';
