-- SIG-845 · HT-21 · pruebas como sigma_app (sin superusuario, sin BYPASSRLS). Base desechable sigma_ht21_qa.
\set ON_ERROR_STOP off
\pset format unaligned
\pset tuples_only on
\set sm '6d765758-1d36-4595-8f1f-d4a7171011ed'
\set mn 'be693524-66db-4d6a-b003-4207339cd023'
\echo === CA-2: el rol
SELECT 'rolsuper=' || rolsuper || ' rolbypassrls=' || rolbypassrls || ' rolcreaterole=' || rolcreaterole || ' rolcreatedb=' || rolcreatedb || ' rolinherit=' || rolinherit FROM pg_roles WHERE rolname='sigma_app';
SELECT 'objetos_propios_en_public=' || count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND pg_get_userbyid(c.relowner) IN ('sigma_app','sigma_plataforma');
SELECT 'crear_en_public=' || has_schema_privilege('sigma_app','public','CREATE');
SELECT 'miembro_de=' || coalesce(string_agg(r.rolname, ','), '-') FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.roleid JOIN pg_roles u ON u.oid=m.member WHERE u.rolname='sigma_app';

\echo === CA-1: tablas con tenant_id vs tablas con RLS y politica
SELECT 'con_tenant_id=' || count(*) FROM information_schema.columns c JOIN information_schema.tables t USING(table_schema,table_name) WHERE c.table_schema='public' AND c.column_name='tenant_id' AND t.table_type='BASE TABLE';
SELECT 'con_RLS_activo=' || count(*) FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind='r' AND c.relrowsecurity;
SELECT 'con_politica_tenant_aislamiento=' || count(DISTINCT tablename) FROM pg_policies WHERE schemaname='public' AND policyname='tenant_aislamiento';
SELECT 'tablas_con_tenant_id_SIN_RLS_o_sin_politica=' || coalesce(string_agg(c.table_name, ','), '(ninguna)') FROM information_schema.columns c JOIN information_schema.tables t USING(table_schema,table_name) JOIN pg_class k ON k.relname=c.table_name AND k.relnamespace='public'::regnamespace WHERE c.table_schema='public' AND c.column_name='tenant_id' AND t.table_type='BASE TABLE' AND (NOT k.relrowsecurity OR NOT EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname='public' AND p.tablename=c.table_name AND p.policyname='tenant_aislamiento'));
SELECT 'FORCE_RLS_activo_en=' || count(*) FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind='r' AND c.relforcerowsecurity;

\echo === CA-3: sin contexto de tenant -> 0 filas
RESET app.tenant_id;
SELECT 'sin_contexto (RESET) ' || t || '=' || n FROM (
  SELECT 'proyectos' t, (SELECT count(*) FROM proyectos) n UNION ALL
  SELECT 'fichas_monitoreo', (SELECT count(*) FROM fichas_monitoreo) UNION ALL
  SELECT 'personal', (SELECT count(*) FROM personal) UNION ALL
  SELECT 'gas_lecturas', (SELECT count(*) FROM gas_lecturas) UNION ALL
  SELECT 'programas', (SELECT count(*) FROM programas) UNION ALL
  SELECT 'retencion_recursos', (SELECT count(*) FROM retencion_recursos) UNION ALL
  SELECT 'gas_archivos_originales', (SELECT count(*) FROM gas_archivos_originales) UNION ALL
  SELECT 'ausencias', (SELECT count(*) FROM ausencias)) x;
SET app.tenant_id = '';
SELECT 'sin_contexto (cadena vacia) proyectos=' || count(*) FROM proyectos;

\echo === con el tenant de una organizacion solo se ven las propias (se compara con el recuento real hecho como administrador)
SET app.tenant_id = :'sm';
SELECT 'SM proyectos=' || count(*) || ' personal=' || (SELECT count(*) FROM personal) || ' fichas=' || (SELECT count(*) FROM fichas_monitoreo) || ' programas=' || (SELECT count(*) FROM programas) || ' filas_de_otro_tenant_en_proyectos=' || (SELECT count(*) FROM proyectos WHERE tenant_id <> :'sm') FROM proyectos;
SET app.tenant_id = :'mn';
SELECT 'MINSUR proyectos=' || count(*) || ' personal=' || (SELECT count(*) FROM personal) || ' fichas=' || (SELECT count(*) FROM fichas_monitoreo) || ' programas=' || (SELECT count(*) FROM programas) || ' gas_lecturas=' || (SELECT count(*) FROM gas_lecturas) FROM proyectos;

\echo === Errores
RESET app.tenant_id;
SET app.tenant_id = 'esto-no-es-un-uuid';
DO $$ BEGIN PERFORM count(*) FROM proyectos; RAISE NOTICE 'E1 FALLA: acepto un tenant que no es UUID'; EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'E1 tenant que no es UUID -> % %', SQLSTATE, SQLERRM; END $$;
SET app.tenant_id = :'sm';
DO $$ BEGIN
  INSERT INTO retencion_recursos(programa_id, tenant_id, tipo, fuente, recurso_id, nombre, fecha_base) VALUES ('be693524-66db-4d6a-b003-4207339cd023','be693524-66db-4d6a-b003-4207339cd023','fichas','fichas_monitoreo',gen_random_uuid(),'QA845 E2',now());
  RAISE NOTICE 'E2 FALLA: con tenant SM se inserto una fila de MINSUR';
EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'E2 INSERT de MINSUR con tenant SM -> % %', SQLSTATE, left(SQLERRM,90); END $$;
DO $$ BEGIN
  INSERT INTO retencion_recursos(programa_id, tipo, fuente, recurso_id, nombre, fecha_base) VALUES ('be693524-66db-4d6a-b003-4207339cd023','fichas','fichas_monitoreo',gen_random_uuid(),'QA845 E2b',now());
  RAISE NOTICE 'E2b FALLA: con tenant SM se inserto una fila con programa de MINSUR (sin tenant_id)';
EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'E2b INSERT con programa de MINSUR sin tenant_id y tenant SM -> % %', SQLSTATE, left(SQLERRM,90); END $$;
RESET app.tenant_id;
DO $$ DECLARE n int; BEGIN
  BEGIN
    INSERT INTO retencion_recursos(programa_id, tenant_id, tipo, fuente, recurso_id, nombre, fecha_base) VALUES ('6d765758-1d36-4595-8f1f-d4a7171011ed','6d765758-1d36-4595-8f1f-d4a7171011ed','fichas','fichas_monitoreo',gen_random_uuid(),'QA845 E3',now());
    RAISE NOTICE 'E3 FALLA: sin contexto se inserto una fila';
  EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'E3 INSERT sin contexto -> % %', SQLSTATE, left(SQLERRM,90); END;
  UPDATE retencion_recursos SET nombre='QA845-HACK'; GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'E4 UPDATE sin contexto -> % filas afectadas', n;
  DELETE FROM retencion_recursos; GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'E5 DELETE sin contexto -> % filas afectadas', n;
  UPDATE proyectos SET activo=false; GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'E6 UPDATE proyectos sin contexto -> % filas afectadas', n;
  BEGIN TRUNCATE retencion_recursos; RAISE NOTICE 'E7 FALLA: TRUNCATE permitido'; EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'E7 TRUNCATE -> % %', SQLSTATE, left(SQLERRM,70); END;
END $$;
SET app.tenant_id = :'sm';
DO $$ DECLARE n int; BEGIN
  UPDATE retencion_recursos SET nombre = nombre WHERE programa_id='be693524-66db-4d6a-b003-4207339cd023'; GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'E8 UPDATE de filas de MINSUR con tenant SM -> % filas afectadas', n;
  UPDATE retencion_recursos SET tenant_id='6d765758-1d36-4595-8f1f-d4a7171011ed'; GET DIAGNOSTICS n = ROW_COUNT; RAISE NOTICE 'E9 mover filas propias a otro tenant (UPDATE tenant_id) -> % filas afectadas', n;
EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'E9 -> % %', SQLSTATE, left(SQLERRM,90); END $$;

ROLLBACK;
