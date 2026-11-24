\set ON_ERROR_STOP on
\pset format unaligned
\pset tuples_only on
BEGIN;
INSERT INTO gas_importaciones(programa_id,nombre_archivo,origen,filas_total,filas_omitidas) SELECT id,'t','hanwei',0,0 FROM programas WHERE codigo='SM' RETURNING id \gset i_
CREATE TEMP TABLE ids(id bigint);
CREATE OR REPLACE PROCEDURE pg_temp.lote(n int, k int, imp uuid) LANGUAGE plpgsql AS $$
BEGIN
 WITH x AS (INSERT INTO gas_lecturas(programa_id,importacion_id,gas,equipo,origen,fecha_local,valor,unidad,hash) SELECT (SELECT id FROM programas WHERE codigo='SM'),imp,'CO','E','hanwei','2025-01-01'::timestamp+make_interval(secs=>k*500+g),0,'ppm',md5((k*500+g)::text) FROM generate_series(1,500) g RETURNING id) INSERT INTO ids SELECT id FROM x;
END $$;
CREATE TEMP TABLE m(k int, que text, ms numeric);
DO $$ DECLARE t timestamptz; k int; imp uuid; BEGIN
 SELECT id INTO imp FROM gas_importaciones WHERE nombre_archivo='t';
 FOR k IN 0..29 LOOP
  TRUNCATE ids;
  t:=clock_timestamp(); CALL pg_temp.lote(500,k,imp); INSERT INTO m VALUES(k,'lecturas',1000*extract(epoch from clock_timestamp()-t));
  t:=clock_timestamp(); INSERT INTO gas_lectura_fuentes(lectura_id,importacion_id) SELECT id,imp FROM ids; INSERT INTO m VALUES(k,'fuentes',1000*extract(epoch from clock_timestamp()-t));
 END LOOP; END $$;
SELECT que, k, round(ms) FROM m WHERE k IN (0,5,10,15,20,25,29) ORDER BY 1,2;
ROLLBACK;
