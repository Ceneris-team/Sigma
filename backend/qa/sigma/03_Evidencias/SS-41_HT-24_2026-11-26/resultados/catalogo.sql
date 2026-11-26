\pset footer off
\echo == 1. tablas con tenant_id, nulos permitidos y sin indice que empiece por tenant_id
select count(*) as tablas_con_tenant,
  count(*) filter (where a.attnotnull) as tenant_not_null,
  count(*) filter (where not exists (select 1 from pg_index i where i.indrelid=c.oid and i.indkey[0]=a.attnum)) as sin_indice_tenant_primero,
  count(*) filter (where not exists (select 1 from pg_index i where i.indrelid=c.oid and a.attnum = any(i.indkey))) as sin_ningun_indice_con_tenant
from pg_class c join pg_namespace n on n.oid=c.relnamespace and n.nspname='public' join pg_attribute a on a.attrelid=c.oid and a.attname='tenant_id' and not a.attisdropped where c.relkind='r';
\echo == 2. cuales no tienen indice que empiece por tenant_id
select string_agg(c.relname, ', ' order by c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace and n.nspname='public' join pg_attribute a on a.attrelid=c.oid and a.attname='tenant_id' and not a.attisdropped where c.relkind='r' and not exists (select 1 from pg_index i where i.indrelid=c.oid and i.indkey[0]=a.attnum);
\echo == 3. tablas con tenant_id que todavia tienen programa_id que admite NULL
select string_agg(c.relname, ', ' order by c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace and n.nspname='public' join pg_attribute a on a.attrelid=c.oid and a.attname='tenant_id' join pg_attribute p on p.attrelid=c.oid and p.attname='programa_id' and not p.attnotnull where c.relkind='r';
\echo == 4. tablas SIN tenant_id (globales)
select string_agg(c.relname, ', ' order by c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace and n.nspname='public' where c.relkind='r' and not exists (select 1 from pg_attribute a where a.attrelid=c.oid and a.attname='tenant_id' and not a.attisdropped);
\echo == 5. organizaciones: columnas
select string_agg(column_name||':'||data_type, ', ') from information_schema.columns where table_name='organizaciones';
