select string_agg(format('select %L t, count(*) c from %I.%I', table_name, table_schema, table_name), ' union all ' order by table_name) from information_schema.tables where table_schema='public' and table_type='BASE TABLE' \gset
:string_agg order by 1;
