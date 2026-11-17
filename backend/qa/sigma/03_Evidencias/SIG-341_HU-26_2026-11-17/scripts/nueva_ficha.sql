\set ON_ERROR_STOP off
\pset tuples_only on
\pset format unaligned
BEGIN;
DO $$
DECLARE f fichas_monitoreo; nid uuid := gen_random_uuid(); v_ult int; v_nueva int; v1 uuid; ag uuid;
BEGIN
  SELECT id INTO ag FROM agentes_monitoreo WHERE clave='qa_sig645_dosimetria';
  SELECT * INTO f FROM fichas_monitoreo WHERE agente_id=ag LIMIT 1;
  SELECT max(version) INTO v_ult FROM agente_definicion_versiones WHERE agente_id=ag;
  SELECT id INTO v1 FROM agente_definicion_versiones WHERE agente_id=ag AND version=1;
  -- N1: ficha nueva sin indicar versión -> toma la vigente
  INSERT INTO fichas_monitoreo SELECT (jsonb_populate_record(NULL::fichas_monitoreo, to_jsonb(f) - 'agente_version_id' - 'agente_definicion' || jsonb_build_object('id', nid))).*;
  SELECT v.version INTO v_nueva FROM fichas_monitoreo x JOIN agente_definicion_versiones v ON v.id=x.agente_version_id WHERE x.id=nid;
  RAISE NOTICE 'N1|%|ficha nueva quedó en la versión % (la vigente es %)', CASE WHEN v_nueva=v_ult THEN 'OK' ELSE 'FALLA' END, v_nueva, v_ult;
  -- N2: ficha nueva pidiendo la versión 1 (vieja) -> rechazo
  BEGIN
    INSERT INTO fichas_monitoreo SELECT (jsonb_populate_record(NULL::fichas_monitoreo, to_jsonb(f) - 'agente_definicion' || jsonb_build_object('id', gen_random_uuid(), 'agente_version_id', v1))).*;
    RAISE NOTICE 'N2|FALLA|se creó una ficha con la versión vieja';
  EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'N2|OK|%', SQLERRM; END;
  -- N3: ficha nueva con una definición falsificada -> se ignora y se guarda la real
  INSERT INTO fichas_monitoreo SELECT (jsonb_populate_record(NULL::fichas_monitoreo, to_jsonb(f) - 'agente_version_id' || jsonb_build_object('id', gen_random_uuid(), 'agente_definicion', '{"nombre":"FALSO","version":99}'::jsonb))).*;
  RAISE NOTICE 'N3|%|definición guardada: versión %', CASE WHEN (SELECT (agente_definicion->>'version')::int FROM fichas_monitoreo WHERE agente_definicion->>'nombre'='FALSO' LIMIT 1) IS NULL THEN 'OK' ELSE 'FALLA' END, (SELECT max((agente_definicion->>'version')::int) FROM fichas_monitoreo WHERE agente_id=ag);
  -- N4: editar datos normales de una ficha sigue permitido
  BEGIN UPDATE fichas_monitoreo SET updated_at=now() WHERE id=f.id; RAISE NOTICE 'N4|OK|editar otros campos de la ficha sigue permitido'; EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'N4|FALLA|%', SQLERRM; END;
EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'NX|FALLA|error preparando la prueba: %', SQLERRM;
END $$;
ROLLBACK;
