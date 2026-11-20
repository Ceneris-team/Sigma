-- HU-47-T02: registro operativo y evidencia mínima que sobreviven a la organización.
CREATE TABLE bajas_organizacion (
  organizacion_id uuid PRIMARY KEY,
  exportacion_id uuid NOT NULL,
  solicitada_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  elegible_desde timestamptz NOT NULL,
  proxima_revision timestamptz NOT NULL DEFAULT clock_timestamp(),
  estado text NOT NULL DEFAULT 'pendiente'
    CHECK (estado IN ('pendiente', 'retenida', 'limpiando', 'verificada')),
  filas_borradas jsonb,
  rutas_pendientes text[],
  archivos_borrados integer NOT NULL DEFAULT 0,
  archivos_ausentes integer NOT NULL DEFAULT 0,
  archivos_compartidos integer NOT NULL DEFAULT 0,
  verificada_en timestamptz,
  CHECK ((estado = 'verificada') = (verificada_en IS NOT NULL)),
  CHECK (estado <> 'verificada' OR rutas_pendientes IS NULL)
);
CREATE INDEX idx_bajas_organizacion_pendientes
  ON bajas_organizacion(elegible_desde) WHERE estado <> 'verificada';
ALTER TABLE bajas_organizacion ENABLE ROW LEVEL SECURITY;
ALTER TABLE bajas_organizacion FORCE ROW LEVEL SECURITY;
CREATE POLICY baja_organizacion_propia ON bajas_organizacion FOR SELECT
  USING (organizacion_id = sigma_tenant_actual());
CREATE POLICY plataforma_total ON bajas_organizacion FOR ALL TO sigma_plataforma
  USING (true) WITH CHECK (true);

--> statement-breakpoint
-- Depende de las FK reales. Las tablas que todavía tengan hijos se reintentan
-- dentro de la misma transacción. Una dependencia irresoluble revierte la baja.
CREATE FUNCTION hu47_borrar_filas(p_tenant uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE
  pendientes text[];
  siguiente text[];
  tabla text;
  totales jsonb := '{}'::jsonb;
  cantidad bigint;
  restantes boolean;
BEGIN
  PERFORM pg_advisory_xact_lock(69365023);
  IF NOT EXISTS (
    SELECT 1 FROM bajas_organizacion
      WHERE organizacion_id=p_tenant AND elegible_desde<=clock_timestamp()
        AND estado IN ('pendiente','retenida')
  ) OR EXISTS (
    SELECT 1 FROM retencion_bloqueos WHERE tenant_id=p_tenant AND liberado_en IS NULL
  ) OR EXISTS (
    SELECT 1 FROM retencion_recursos r JOIN retencion_politicas p
      ON p.tenant_id=r.tenant_id AND p.tipo=r.tipo
     WHERE r.tenant_id=p_tenant AND r.eliminado_en IS NULL AND p.activa
       AND r.fecha_base + make_interval(days=>p.dias) > clock_timestamp()
  ) THEN
    RAISE EXCEPTION 'HU47: organización no elegible para borrado';
  END IF;

  FOR tabla IN
    SELECT c.table_name::text FROM information_schema.columns c
    JOIN information_schema.tables t USING(table_schema,table_name)
    WHERE c.table_schema='public' AND t.table_type='BASE TABLE' AND c.column_name='tenant_id'
  LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE tenant_id=$1',tabla)
      INTO cantidad USING p_tenant;
    totales := totales || jsonb_build_object(tabla,cantidad);
  END LOOP;

  SELECT array_agg(c.table_name::text ORDER BY c.table_name) INTO pendientes
    FROM information_schema.columns c JOIN information_schema.tables t USING(table_schema,table_name)
   WHERE c.table_schema='public' AND t.table_type='BASE TABLE' AND c.column_name='tenant_id'
     -- Las revisiones publicadas se eliminan por la cascada de programas.
     AND c.table_name NOT IN ('programas','retencion_recursos','retencion_archivos_pendientes',
       'agente_definicion_versiones','plantillas_entregables','agentes_monitoreo');
  WHILE cardinality(pendientes)>0 LOOP
    siguiente := ARRAY[]::text[];
    FOREACH tabla IN ARRAY pendientes LOOP
      BEGIN
        EXECUTE format('DELETE FROM public.%I WHERE tenant_id=$1',tabla) USING p_tenant;
      EXCEPTION WHEN foreign_key_violation THEN
        siguiente := array_append(siguiente,tabla);
      END;
    END LOOP;
    IF pendientes=siguiente THEN
      RAISE EXCEPTION 'HU47: dependencias de borrado sin resolver: %',siguiente;
    END IF;
    pendientes := siguiente;
  END LOOP;
  DELETE FROM retencion_archivos_pendientes WHERE tenant_id=p_tenant;
  DELETE FROM retencion_recursos WHERE tenant_id=p_tenant;
  DELETE FROM programas WHERE id=p_tenant;
  DELETE FROM organizaciones WHERE id=p_tenant;
  IF NOT FOUND THEN RAISE EXCEPTION 'HU47: organizacion inexistente'; END IF;

  FOR tabla IN
    SELECT c.table_name::text FROM information_schema.columns c
    JOIN information_schema.tables t USING(table_schema,table_name)
    WHERE c.table_schema='public' AND t.table_type='BASE TABLE' AND c.column_name='tenant_id'
  LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I WHERE tenant_id=$1)',tabla)
       INTO restantes USING p_tenant;
    IF restantes THEN RAISE EXCEPTION 'HU47: quedan filas en %',tabla; END IF;
  END LOOP;
  RETURN totales;
END;
$$;
REVOKE EXECUTE ON FUNCTION hu47_borrar_filas(uuid) FROM PUBLIC, sigma_app;
GRANT EXECUTE ON FUNCTION hu47_borrar_filas(uuid) TO sigma_plataforma;
