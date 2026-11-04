BEGIN;
-- HT-20. Se ejecuta en UNA transacción (también con el runner manual).
-- Requiere la cadena de develop hasta 0116. No elige un dueño para conflictos.
-- Los catálogos SM/CV ya fueron repartidos por 0087/0089; aquí se completan
-- descendientes, personal histórico y las dos fuentes legadas sin programa.
--
-- QUÉ HACE: da a cada fila de `tablas` un tenant_id, deducido de su programa_id
-- o de su padre en `relaciones`, y luego instala restricciones y triggers.
-- Antes de instalarlos valida dos cosas y aborta si alguna falla:
--   1. "% tiene % filas sin organización": ninguna regla le asignó dueño a esas
--      filas. Suele ser un fallo de esta migración: falta la tabla en
--      `relaciones` o un UPDATE propio, como el de alertas_vencimiento, que
--      llega a equipos por entidad_id sin clave foránea.
--   2. "%.% cruza organizaciones (% filas)": la fila y su padre son de espacios
--      distintos. Es un problema de datos: viene de cuando solo existía San
--      Martín y los catálogos no estaban separados por espacio.
--
-- QUÉ HACER SI ABORTA: revierte todo el archivo, así que no deja nada a medias.
--   - Respaldar la base con pg_dump antes de tocar datos.
--   - Revisar fila por fila en un script aparte, y corregir aquí solo el caso 1.
--   - En el caso 2, apuntar la fila al agente equivalente de su espacio. Si no
--     existe, decidir con el responsable del proyecto antes de borrarla.
--   - No desactivar estas validaciones ni elegir un dueño automático: una fila
--     en la organización equivocada expone datos de otro cliente.
--
-- Referencia: el 04/11/2026, en la base local, el caso 2 fueron 6 filas: 3 metas
-- pasaron a "Radiación UV" de San Martín, y se borraron 2 alcances sin
-- equivalente y 1 contador de códigos sin fichas. Son datos de esa base: en
-- otra hay que revisar los suyos.
--
-- El runner registra por nombre de archivo: editar esto no lo vuelve a ejecutar
-- en una base donde ya se aplicó.
DO $migration$
DECLARE
  tabla text;
  relacion jsonb;
  id_sm uuid;
  id_cv uuid;
  historico uuid;
  n bigint;
  cambios bigint;
  pasada integer;
  tablas jsonb := '["personal","usuario_programa_rol","catalogo_opciones","oportunidades_comerciales","programa_modulos","programa_rol_modulos","programa_agentes","notificaciones_espacio","tipos_equipo","equipos","proyecto_equipos","certificados_calibracion","equipos_historial_estado","alertas_vencimiento","proyecto_headcount_importaciones","proyecto_headcounts","fichas_monitoreo","historial_ficha","evaluaciones_programadas","contadores_codigo_ficha","ficha_archivos_equipo","ficha_fotos","ficha_firmas","informes","informe_versiones","cadenas_custodia","cadena_custodia_items","equipos_fuente_vibracion","gas_importaciones","gas_lecturas","gas_lectura_fuentes","gas_justificaciones","gas_alarma_justificaciones","gas_registro_seguridad","gas_umbrales","gas_analisis_ia","gas_detectores","horas_extra_solicitudes","personal_historial_disponibilidad","ausencias","tipos_habilitacion","personal_habilitaciones","jornadas_campo","personal_sap","ajustes_descanso","clientes","sedes_mineras","sedes_config_mensual","agentes_monitoreo","programas","contadores_codigo_proyecto","proyectos","proyecto_personal","proyectos_historial","proyecto_metas_monitoreo","cronograma_bloques","cronograma_dias","proyecto_sustentos","regimenes_laborales","proyecto_alcance_servicio","proyecto_alcance_agentes"]'::jsonb;
  relaciones jsonb := '[{"table":"personal","column":"sede_id","parent":"sedes_mineras","key":"id"},{"table":"personal","column":"programa_origen_id","parent":"programas","key":"id"},{"table":"usuario_programa_rol","column":"programa_id","parent":"programas","key":"id"},{"table":"horas_extra_solicitudes","column":"personal_id","parent":"personal","key":"id"},{"table":"horas_extra_solicitudes","column":"proyecto_id","parent":"proyectos","key":"id"},{"table":"personal_historial_disponibilidad","column":"personal_id","parent":"personal","key":"id"},{"table":"ausencias","column":"personal_id","parent":"personal","key":"id"},{"table":"tipos_habilitacion","column":"sede_minera_id","parent":"sedes_mineras","key":"id"},{"table":"personal_habilitaciones","column":"personal_id","parent":"personal","key":"id"},{"table":"personal_habilitaciones","column":"tipo_habilitacion_id","parent":"tipos_habilitacion","key":"id"},{"table":"jornadas_campo","column":"personal_id","parent":"personal","key":"id"},{"table":"jornadas_campo","column":"proyecto_id","parent":"proyectos","key":"id"},{"table":"ajustes_descanso","column":"personal_id","parent":"personal","key":"id"},{"table":"clientes","column":"programa_id","parent":"programas","key":"id"},{"table":"sedes_mineras","column":"programa_id","parent":"programas","key":"id"},{"table":"sedes_config_mensual","column":"sede_minera_id","parent":"sedes_mineras","key":"id"},{"table":"agentes_monitoreo","column":"programa_id","parent":"programas","key":"id"},{"table":"contadores_codigo_proyecto","column":"programa_id","parent":"programas","key":"id"},{"table":"proyectos","column":"cliente_id","parent":"clientes","key":"id"},{"table":"proyectos","column":"sede_minera_id","parent":"sedes_mineras","key":"id"},{"table":"proyectos","column":"programa_id","parent":"programas","key":"id"},{"table":"proyectos","column":"encargado_personal_id","parent":"personal","key":"id"},{"table":"proyecto_personal","column":"proyecto_id","parent":"proyectos","key":"id"},{"table":"proyecto_personal","column":"personal_id","parent":"personal","key":"id"},{"table":"proyectos_historial","column":"proyecto_id","parent":"proyectos","key":"id"},{"table":"proyecto_metas_monitoreo","column":"proyecto_id","parent":"proyectos","key":"id"},{"table":"proyecto_metas_monitoreo","column":"agente_id","parent":"agentes_monitoreo","key":"id"},{"table":"cronograma_bloques","column":"proyecto_id","parent":"proyectos","key":"id"},{"table":"cronograma_dias","column":"proyecto_id","parent":"proyectos","key":"id"},{"table":"proyecto_sustentos","column":"proyecto_id","parent":"proyectos","key":"id"},{"table":"proyecto_headcount_importaciones","column":"proyecto_id","parent":"proyectos","key":"id"},{"table":"proyecto_headcounts","column":"proyecto_id","parent":"proyectos","key":"id"},{"table":"proyecto_headcounts","column":"importacion_id","parent":"proyecto_headcount_importaciones","key":"id"},{"table":"oportunidades_comerciales","column":"cliente_id","parent":"clientes","key":"id"},{"table":"oportunidades_comerciales","column":"sede_minera_id","parent":"sedes_mineras","key":"id"},{"table":"oportunidades_comerciales","column":"proyecto_id","parent":"proyectos","key":"id"},{"table":"tipos_equipo","column":"programa_id","parent":"programas","key":"id"},{"table":"equipos","column":"tipo_equipo_id","parent":"tipos_equipo","key":"id"},{"table":"equipos","column":"proyecto_asignado_id","parent":"proyectos","key":"id"},{"table":"equipos","column":"programa_id","parent":"programas","key":"id"},{"table":"proyecto_equipos","column":"proyecto_id","parent":"proyectos","key":"id"},{"table":"proyecto_equipos","column":"equipo_id","parent":"equipos","key":"id"},{"table":"certificados_calibracion","column":"equipo_id","parent":"equipos","key":"id"},{"table":"equipos_historial_estado","column":"equipo_id","parent":"equipos","key":"id"},{"table":"fichas_monitoreo","column":"proyecto_id","parent":"proyectos","key":"id"},{"table":"fichas_monitoreo","column":"personal_id","parent":"personal","key":"id"},{"table":"fichas_monitoreo","column":"equipo_id","parent":"equipos","key":"id"},{"table":"fichas_monitoreo","column":"agente_id","parent":"agentes_monitoreo","key":"id"},{"table":"historial_ficha","column":"ficha_id","parent":"fichas_monitoreo","key":"id"},{"table":"evaluaciones_programadas","column":"proyecto_id","parent":"proyectos","key":"id"},{"table":"evaluaciones_programadas","column":"agente_id","parent":"agentes_monitoreo","key":"id"},{"table":"contadores_codigo_ficha","column":"proyecto_id","parent":"proyectos","key":"id"},{"table":"contadores_codigo_ficha","column":"agente_id","parent":"agentes_monitoreo","key":"id"},{"table":"ficha_archivos_equipo","column":"ficha_id","parent":"fichas_monitoreo","key":"id"},{"table":"ficha_archivos_equipo","column":"equipo_id","parent":"equipos","key":"id"},{"table":"ficha_fotos","column":"ficha_id","parent":"fichas_monitoreo","key":"id"},{"table":"ficha_fotos","column":"proyecto_id","parent":"proyectos","key":"id"},{"table":"ficha_firmas","column":"ficha_id","parent":"fichas_monitoreo","key":"id"},{"table":"informes","column":"proyecto_id","parent":"proyectos","key":"id"},{"table":"informe_versiones","column":"informe_id","parent":"informes","key":"id"},{"table":"cadenas_custodia","column":"proyecto_id","parent":"proyectos","key":"id"},{"table":"cadenas_custodia","column":"agente_id","parent":"agentes_monitoreo","key":"id"},{"table":"cadenas_custodia","column":"sede_id","parent":"sedes_mineras","key":"id"},{"table":"cadena_custodia_items","column":"cadena_custodia_id","parent":"cadenas_custodia","key":"id"},{"table":"cadena_custodia_items","column":"ficha_id","parent":"fichas_monitoreo","key":"id"},{"table":"gas_importaciones","column":"programa_id","parent":"programas","key":"id"},{"table":"gas_lecturas","column":"programa_id","parent":"programas","key":"id"},{"table":"gas_lecturas","column":"importacion_id","parent":"gas_importaciones","key":"id"},{"table":"gas_lectura_fuentes","column":"lectura_id","parent":"gas_lecturas","key":"id"},{"table":"gas_lectura_fuentes","column":"importacion_id","parent":"gas_importaciones","key":"id"},{"table":"gas_justificaciones","column":"programa_id","parent":"programas","key":"id"},{"table":"gas_alarma_justificaciones","column":"programa_id","parent":"programas","key":"id"},{"table":"gas_registro_seguridad","column":"programa_id","parent":"programas","key":"id"},{"table":"gas_umbrales","column":"programa_id","parent":"programas","key":"id"},{"table":"gas_analisis_ia","column":"programa_id","parent":"programas","key":"id"},{"table":"gas_detectores","column":"programa_id","parent":"programas","key":"id"},{"table":"catalogo_opciones","column":"programa_id","parent":"programas","key":"id"},{"table":"programa_modulos","column":"programa_id","parent":"programas","key":"id"},{"table":"programa_rol_modulos","column":"programa_id","parent":"programas","key":"id"},{"table":"programa_agentes","column":"programa_id","parent":"programas","key":"id"},{"table":"programa_agentes","column":"agente_id","parent":"agentes_monitoreo","key":"id"},{"table":"notificaciones_espacio","column":"programa_id","parent":"programas","key":"id"},{"table":"fichas_monitoreo","column":"cadena_custodia_id","parent":"cadenas_custodia","key":"id"},{"table":"notificaciones_espacio","column":"ficha_id","parent":"fichas_monitoreo","key":"id"},{"table":"cronograma_dias","column":"regimen_id","parent":"regimenes_laborales","key":"id"},{"table":"proyecto_alcance_servicio","column":"proyecto_id","parent":"proyectos","key":"id"},{"table":"proyecto_alcance_agentes","column":"proyecto_id","parent":"proyectos","key":"id"},{"table":"proyecto_alcance_agentes","column":"agente_id","parent":"agentes_monitoreo","key":"id"}]'::jsonb;
BEGIN
  -- Bloqueo antes del backfill: no pueden entrar filas entre el reparto y
  -- la instalación de restricciones. Cualquier error revierte TODO el archivo.
  FOR tabla IN SELECT jsonb_array_elements_text(tablas) LOOP
    EXECUTE format('LOCK TABLE %I IN ACCESS EXCLUSIVE MODE', tabla);
  END LOOP;

  CREATE TABLE IF NOT EXISTS organizaciones (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre varchar(200) NOT NULL,
    plan varchar(40) NOT NULL DEFAULT 'estandar',
    estado varchar(20) NOT NULL DEFAULT 'activo',
    configuracion jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT organizaciones_plan_check CHECK (btrim(plan) <> ''),
    CONSTRAINT organizaciones_estado_check CHECK (estado IN ('activo', 'completado', 'inactivo', 'en_construccion')),
    CONSTRAINT organizaciones_configuracion_check CHECK (jsonb_typeof(configuracion) = 'object')
  );

  INSERT INTO organizaciones (id, nombre, estado, created_at, updated_at)
    SELECT id, nombre, estado::text, created_at, updated_at FROM programas
    ON CONFLICT (id) DO NOTHING;

  SELECT id INTO id_sm FROM programas WHERE codigo = 'SM' AND NOT es_demo;
  SELECT id INTO id_cv FROM programas WHERE codigo = 'CV' AND NOT es_demo;
  SELECT id INTO historico FROM programas WHERE personal_sin_programa;

  FOR tabla IN SELECT jsonb_array_elements_text(tablas) LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS tenant_id uuid', tabla);
  END LOOP;
  UPDATE programas SET tenant_id = id WHERE tenant_id IS NULL;

  -- Recupera solamente las reglas de 0087 para altas legadas posteriores.
  UPDATE catalogo_opciones SET programa_id = id_cv WHERE programa_id IS NULL;
  UPDATE agentes_monitoreo SET programa_id = CASE WHEN catalogo_san_martin THEN id_sm ELSE id_cv END WHERE programa_id IS NULL;
  UPDATE tipos_equipo SET programa_id = id_sm WHERE programa_id IS NULL;
  -- Una referencia a varios programas se detecta al validar las relaciones.
  UPDATE clientes c SET programa_id = coalesce(
    (SELECT p.programa_id FROM proyectos p WHERE p.cliente_id = c.id AND p.programa_id IS NOT NULL LIMIT 1), id_sm)
    WHERE c.programa_id IS NULL;
  UPDATE sedes_mineras s SET programa_id = coalesce(
    (SELECT p.programa_id FROM proyectos p WHERE p.sede_minera_id = s.id AND p.programa_id IS NOT NULL LIMIT 1), id_sm)
    WHERE s.programa_id IS NULL;
  -- Personal anterior a los espacios: primero manda su uso inequívoco en
  -- proyectos. Solo el personal sin referencias cae a la planilla histórica.
  CREATE TEMP TABLE ht20_personal_usos ON COMMIT DROP AS
    SELECT pp.personal_id, p.programa_id FROM proyecto_personal pp JOIN proyectos p ON p.id = pp.proyecto_id
    UNION SELECT f.personal_id, p.programa_id FROM fichas_monitoreo f JOIN proyectos p ON p.id = f.proyecto_id WHERE f.personal_id IS NOT NULL
    UNION SELECT j.personal_id, p.programa_id FROM jornadas_campo j JOIN proyectos p ON p.id = j.proyecto_id
    UNION SELECT h.personal_id, p.programa_id FROM horas_extra_solicitudes h JOIN proyectos p ON p.id = h.proyecto_id
    UNION SELECT encargado_personal_id, programa_id FROM proyectos WHERE encargado_personal_id IS NOT NULL;
  SELECT count(*) INTO n FROM (
    SELECT u.personal_id FROM ht20_personal_usos u JOIN personal pe ON pe.id = u.personal_id
      WHERE pe.programa_origen_id IS NULL AND u.programa_id IS NOT NULL
      GROUP BY u.personal_id HAVING count(DISTINCT u.programa_id) > 1
  ) AS conflictos;
  IF n > 0 THEN RAISE EXCEPTION 'HT-20: % personas sin origen están referenciadas por varias organizaciones', n; END IF;
  UPDATE personal pe SET programa_origen_id = u.programa_id
    FROM ht20_personal_usos u WHERE pe.id = u.personal_id AND pe.programa_origen_id IS NULL AND u.programa_id IS NOT NULL;
  UPDATE personal SET programa_origen_id = historico WHERE programa_origen_id IS NULL;

  -- Fuentes históricas exclusivas: 0057 (padrón SAP de CV) y 0050 (TARMA/SM).
  UPDATE personal_sap SET tenant_id = id_cv WHERE tenant_id IS NULL;
  UPDATE equipos_fuente_vibracion SET tenant_id = id_sm WHERE tenant_id IS NULL;

  -- Los regímenes eran definiciones compartidas por código. Copias propias
  -- conservan el significado y reencaminan cada día del cronograma a su dueño.
  ALTER TABLE regimenes_laborales DROP CONSTRAINT IF EXISTS regimenes_laborales_codigo_key;
  ALTER TABLE personal DROP CONSTRAINT IF EXISTS personal_dni_key;
  ALTER TABLE personal_sap DROP CONSTRAINT IF EXISTS personal_sap_cod_sap_key;
  CREATE TEMP TABLE ht20_regimen_map ON COMMIT DROP AS
    SELECT r.id AS origen, g.id AS tenant,
           CASE WHEN g.id = coalesce(id_sm, (SELECT id FROM programas ORDER BY id LIMIT 1)) THEN r.id ELSE gen_random_uuid() END AS destino
      FROM regimenes_laborales r CROSS JOIN programas g WHERE r.tenant_id IS NULL;
  INSERT INTO regimenes_laborales (id, tenant_id, codigo, nombre, dias_trabajo, dias_descanso, descripcion, activo, created_at, updated_at)
    SELECT m.destino, m.tenant, r.codigo, r.nombre, r.dias_trabajo, r.dias_descanso, r.descripcion, r.activo, r.created_at, r.updated_at
      FROM ht20_regimen_map m JOIN regimenes_laborales r ON r.id = m.origen WHERE m.destino <> m.origen;
  UPDATE regimenes_laborales r SET tenant_id = m.tenant FROM ht20_regimen_map m WHERE r.id = m.origen AND m.destino = m.origen;
  UPDATE cronograma_dias d SET regimen_id = m.destino
    FROM proyectos p, ht20_regimen_map m
    WHERE d.proyecto_id = p.id AND d.regimen_id = m.origen AND p.programa_id = m.tenant;

  -- Semillas directas; después se propaga por las relaciones de negocio.
  FOR tabla IN SELECT jsonb_array_elements_text(tablas) LOOP
    IF tabla <> 'programas' AND EXISTS (
      SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = tabla AND c.column_name = 'programa_id'
    ) THEN
      EXECUTE format('UPDATE %I SET tenant_id = programa_id WHERE tenant_id IS NULL AND programa_id IS NOT NULL', tabla);
    END IF;
  END LOOP;
  UPDATE personal SET tenant_id = programa_origen_id WHERE tenant_id IS NULL;
  FOR pasada IN 1..60 LOOP
    cambios := 0;
    FOR relacion IN SELECT jsonb_array_elements(relaciones) LOOP
      EXECUTE format('UPDATE %I h SET tenant_id = p.tenant_id FROM %I p WHERE h.%I = p.%I AND h.tenant_id IS NULL AND p.tenant_id IS NOT NULL',
        relacion->>'table', relacion->>'parent', relacion->>'column', relacion->>'key');
      GET DIAGNOSTICS n = ROW_COUNT;
      cambios := cambios + n;
    END LOOP;
    EXIT WHEN cambios = 0;
  END LOOP;

  -- Las alertas apuntan a su equipo con entidad_id, sin clave foránea.
  UPDATE alertas_vencimiento a SET tenant_id = e.tenant_id
    FROM equipos e WHERE a.entidad_id = e.id AND a.tipo_entidad = 'equipo_calibracion' AND a.tenant_id IS NULL;

  -- Solo cotizaciones históricas SIN vínculos tenían el catálogo general SM.
  UPDATE oportunidades_comerciales SET tenant_id = id_sm
    WHERE tenant_id IS NULL AND proyecto_id IS NULL AND cliente_id IS NULL AND sede_minera_id IS NULL;

  -- El alias de programa nunca vuelve a significar "compartido".
  FOR tabla IN SELECT jsonb_array_elements_text(tablas) LOOP
    IF EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = tabla AND c.column_name = 'programa_id') THEN
      EXECUTE format('UPDATE %I SET programa_id = tenant_id WHERE programa_id IS NULL', tabla);
      EXECUTE format('ALTER TABLE %I ALTER COLUMN programa_id SET NOT NULL', tabla);
    END IF;
  END LOOP;
  ALTER TABLE personal ALTER COLUMN programa_origen_id SET NOT NULL;

  FOR tabla IN SELECT jsonb_array_elements_text(tablas) LOOP
    EXECUTE format('SELECT count(*) FROM %I WHERE tenant_id IS NULL', tabla) INTO n;
    IF n > 0 THEN RAISE EXCEPTION 'HT-20: % tiene % filas sin organización. Revisar antes de migrar.', tabla, n; END IF;
  END LOOP;
  FOR relacion IN SELECT jsonb_array_elements(relaciones) LOOP
    EXECUTE format('SELECT count(*) FROM %I h JOIN %I p ON h.%I = p.%I WHERE h.tenant_id <> p.tenant_id',
      relacion->>'table', relacion->>'parent', relacion->>'column', relacion->>'key') INTO n;
    IF n > 0 THEN RAISE EXCEPTION 'HT-20: %.% cruza organizaciones (% filas)', relacion->>'table', relacion->>'column', n; END IF;
  END LOOP;

  FOR tabla IN SELECT jsonb_array_elements_text(tablas) LOOP
    EXECUTE format('ALTER TABLE %I ALTER COLUMN tenant_id SET NOT NULL', tabla);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (tenant_id)', 'idx_' || tabla || '_tenant', tabla);
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = tabla::regclass AND conname = left(tabla || '_tenant_id_organizaciones_id_fk', 63)) THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (tenant_id) REFERENCES organizaciones(id) ON DELETE RESTRICT', tabla, tabla || '_tenant_id_organizaciones_id_fk');
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = tabla AND c.column_name = 'id') THEN
      EXECUTE format('CREATE UNIQUE INDEX IF NOT EXISTS %I ON %I (id, tenant_id)', 'uq_' || tabla || '_id_tenant', tabla);
    END IF;
  END LOOP;

  -- FKs compuestas: protección también en SQL directo y ante concurrencia.
  FOR relacion IN SELECT jsonb_array_elements(relaciones) LOOP
    tabla := 'fk_' || (relacion->>'table') || '_' || (relacion->>'column') || '_tenant';
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = (relacion->>'table')::regclass AND conname = left(tabla, 63)) THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY (%I, tenant_id) REFERENCES %I (%I, tenant_id) ON DELETE %s',
        relacion->>'table', tabla, relacion->>'column', relacion->>'parent', relacion->>'key',
        CASE WHEN relacion->>'parent' = 'programas' AND relacion->>'table' NOT IN ('personal', 'proyectos') THEN 'CASCADE' ELSE 'NO ACTION' END);
    END IF;
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'programas'::regclass AND conname = 'programas_tenant_identidad_check') THEN
    ALTER TABLE programas ADD CONSTRAINT programas_tenant_identidad_check CHECK (tenant_id = id);
  END IF;
  CREATE UNIQUE INDEX IF NOT EXISTS personal_tenant_dni_key ON personal (tenant_id, dni);
  CREATE UNIQUE INDEX IF NOT EXISTS personal_sap_tenant_cod_sap_key ON personal_sap (tenant_id, cod_sap);
  CREATE UNIQUE INDEX IF NOT EXISTS regimenes_laborales_tenant_codigo_key ON regimenes_laborales (tenant_id, codigo);
  DROP INDEX IF EXISTS clientes_ruc_compartido_key;
  DROP INDEX IF EXISTS sedes_mineras_nombre_compartido_key;
  DROP INDEX IF EXISTS tipos_equipo_nombre_compartido_key;
  DROP INDEX IF EXISTS equipos_numero_serie_compartido_key;
  DROP INDEX IF EXISTS catalogo_opciones_campo_valor_compartido_key;
END $migration$;

-- No se usa contexto de sesión en pools. El dueño sale de una referencia
-- verificada, o se proporciona explícitamente en las raíces sin padre.
CREATE OR REPLACE FUNCTION ht20_asignar_tenant() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $function$
DECLARE
  datos jsonb := to_jsonb(NEW);
  relacion jsonb;
  duenio uuid := NEW.tenant_id;
  padre uuid;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
    RAISE EXCEPTION 'HT-20: no se permite cambiar de organización una fila de %', TG_TABLE_NAME USING ERRCODE = '23514';
  END IF;
  FOR relacion IN SELECT jsonb_array_elements(TG_ARGV[0]::jsonb) LOOP
    IF datos->>(relacion->>'column') IS NOT NULL THEN
      EXECUTE format('SELECT tenant_id FROM %I WHERE %I = $1::%s', relacion->>'parent', relacion->>'key', relacion->>'type')
        INTO padre USING datos->>(relacion->>'column');
      IF padre IS NULL THEN
        RAISE EXCEPTION 'HT-20: referencia sin organización %.%', TG_TABLE_NAME, relacion->>'column' USING ERRCODE = '23503';
      END IF;
      IF duenio IS NOT NULL AND duenio <> padre THEN
        RAISE EXCEPTION 'HT-20: %.% cruza organizaciones', TG_TABLE_NAME, relacion->>'column' USING ERRCODE = '23514';
      END IF;
      duenio := padre;
    END IF;
  END LOOP;
  IF duenio IS NULL THEN RAISE EXCEPTION 'HT-20: organización obligatoria en %', TG_TABLE_NAME USING ERRCODE = '23502'; END IF;
  datos := jsonb_set(datos, '{tenant_id}', to_jsonb(duenio));
  IF datos ? 'programa_id' AND datos->>'programa_id' IS NULL THEN datos := jsonb_set(datos, '{programa_id}', to_jsonb(duenio)); END IF;
  IF datos ? 'programa_origen_id' AND datos->>'programa_origen_id' IS NULL THEN datos := jsonb_set(datos, '{programa_origen_id}', to_jsonb(duenio)); END IF;
  NEW := jsonb_populate_record(NEW, datos);
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION ht20_organizacion_programa() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $function$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.id <> OLD.id OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id) THEN
    RAISE EXCEPTION 'HT-20: identidad de organización inmutable' USING ERRCODE = '23514';
  END IF;
  IF NEW.tenant_id IS NOT NULL AND NEW.tenant_id <> NEW.id THEN
    RAISE EXCEPTION 'HT-20: el programa debe usar su propia organización' USING ERRCODE = '23514';
  END IF;
  NEW.tenant_id := NEW.id;
  INSERT INTO organizaciones (id, nombre, estado) VALUES (NEW.id, NEW.nombre, NEW.estado::text)
    ON CONFLICT (id) DO UPDATE SET nombre = excluded.nombre, estado = excluded.estado, updated_at = now();
  -- Definiciones estándar de 0029, como filas propias del nuevo cliente.
  -- No se leen catálogos privados de otra organización para inicializarlas.
  IF TG_OP = 'INSERT' THEN
    INSERT INTO regimenes_laborales (tenant_id, codigo, nombre, dias_trabajo, dias_descanso)
      SELECT NEW.tenant_id, r.codigo,
             CASE WHEN r.codigo = 'manual' THEN 'Manual / Sin régimen establecido' ELSE 'Régimen ' || r.codigo END,
             r.trabajo, r.descanso
      FROM (VALUES ('14x7',14,7),('4x3',4,3),('14x14',14,14),('7x7',7,7),
                   ('10x5',10,5),('21x7',21,7),('21x14',21,14),('28x14',28,14),
                   ('11x9',11,9),('5x2',5,2),('6x1',6,1),('manual',0,0)) AS r(codigo,trabajo,descanso)
      ON CONFLICT (tenant_id, codigo) DO NOTHING;
  END IF;
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS ht20_organizacion ON programas;
CREATE TRIGGER ht20_organizacion BEFORE INSERT OR UPDATE ON programas
  FOR EACH ROW EXECUTE FUNCTION ht20_organizacion_programa();

-- El borrado explícito de un demo retira su organización sin borrar por
-- accidente datos históricos que todavía estén referenciados a la raíz.
CREATE OR REPLACE FUNCTION ht20_retirar_organizacion() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $function$
BEGIN
  UPDATE organizaciones SET estado = 'inactivo', updated_at = now() WHERE id = OLD.tenant_id;
  RETURN OLD;
END $function$;
DROP TRIGGER IF EXISTS ht20_retirar ON programas;
CREATE TRIGGER ht20_retirar AFTER DELETE ON programas
  FOR EACH ROW EXECUTE FUNCTION ht20_retirar_organizacion();

DROP TRIGGER IF EXISTS ht20_tenant ON personal;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON personal
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"personal","column":"sede_id","parent":"sedes_mineras","key":"id","type":"uuid"},{"table":"personal","column":"programa_origen_id","parent":"programas","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON usuario_programa_rol;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON usuario_programa_rol
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"usuario_programa_rol","column":"programa_id","parent":"programas","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON catalogo_opciones;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON catalogo_opciones
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"catalogo_opciones","column":"programa_id","parent":"programas","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON oportunidades_comerciales;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON oportunidades_comerciales
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"oportunidades_comerciales","column":"cliente_id","parent":"clientes","key":"id","type":"uuid"},{"table":"oportunidades_comerciales","column":"sede_minera_id","parent":"sedes_mineras","key":"id","type":"uuid"},{"table":"oportunidades_comerciales","column":"proyecto_id","parent":"proyectos","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON programa_modulos;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON programa_modulos
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"programa_modulos","column":"programa_id","parent":"programas","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON programa_rol_modulos;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON programa_rol_modulos
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"programa_rol_modulos","column":"programa_id","parent":"programas","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON programa_agentes;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON programa_agentes
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"programa_agentes","column":"programa_id","parent":"programas","key":"id","type":"uuid"},{"table":"programa_agentes","column":"agente_id","parent":"agentes_monitoreo","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON notificaciones_espacio;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON notificaciones_espacio
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"notificaciones_espacio","column":"programa_id","parent":"programas","key":"id","type":"uuid"},{"table":"notificaciones_espacio","column":"ficha_id","parent":"fichas_monitoreo","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON tipos_equipo;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON tipos_equipo
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"tipos_equipo","column":"programa_id","parent":"programas","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON equipos;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON equipos
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"equipos","column":"tipo_equipo_id","parent":"tipos_equipo","key":"id","type":"uuid"},{"table":"equipos","column":"proyecto_asignado_id","parent":"proyectos","key":"id","type":"uuid"},{"table":"equipos","column":"programa_id","parent":"programas","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON proyecto_equipos;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON proyecto_equipos
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"proyecto_equipos","column":"proyecto_id","parent":"proyectos","key":"id","type":"uuid"},{"table":"proyecto_equipos","column":"equipo_id","parent":"equipos","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON certificados_calibracion;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON certificados_calibracion
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"certificados_calibracion","column":"equipo_id","parent":"equipos","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON equipos_historial_estado;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON equipos_historial_estado
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"equipos_historial_estado","column":"equipo_id","parent":"equipos","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON alertas_vencimiento;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON alertas_vencimiento
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[]');

DROP TRIGGER IF EXISTS ht20_tenant ON proyecto_headcount_importaciones;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON proyecto_headcount_importaciones
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"proyecto_headcount_importaciones","column":"proyecto_id","parent":"proyectos","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON proyecto_headcounts;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON proyecto_headcounts
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"proyecto_headcounts","column":"proyecto_id","parent":"proyectos","key":"id","type":"uuid"},{"table":"proyecto_headcounts","column":"importacion_id","parent":"proyecto_headcount_importaciones","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON fichas_monitoreo;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON fichas_monitoreo
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"fichas_monitoreo","column":"proyecto_id","parent":"proyectos","key":"id","type":"uuid"},{"table":"fichas_monitoreo","column":"personal_id","parent":"personal","key":"id","type":"uuid"},{"table":"fichas_monitoreo","column":"equipo_id","parent":"equipos","key":"id","type":"uuid"},{"table":"fichas_monitoreo","column":"agente_id","parent":"agentes_monitoreo","key":"id","type":"uuid"},{"table":"fichas_monitoreo","column":"cadena_custodia_id","parent":"cadenas_custodia","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON historial_ficha;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON historial_ficha
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"historial_ficha","column":"ficha_id","parent":"fichas_monitoreo","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON evaluaciones_programadas;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON evaluaciones_programadas
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"evaluaciones_programadas","column":"proyecto_id","parent":"proyectos","key":"id","type":"uuid"},{"table":"evaluaciones_programadas","column":"agente_id","parent":"agentes_monitoreo","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON contadores_codigo_ficha;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON contadores_codigo_ficha
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"contadores_codigo_ficha","column":"proyecto_id","parent":"proyectos","key":"id","type":"uuid"},{"table":"contadores_codigo_ficha","column":"agente_id","parent":"agentes_monitoreo","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON ficha_archivos_equipo;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON ficha_archivos_equipo
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"ficha_archivos_equipo","column":"ficha_id","parent":"fichas_monitoreo","key":"id","type":"uuid"},{"table":"ficha_archivos_equipo","column":"equipo_id","parent":"equipos","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON ficha_fotos;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON ficha_fotos
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"ficha_fotos","column":"ficha_id","parent":"fichas_monitoreo","key":"id","type":"uuid"},{"table":"ficha_fotos","column":"proyecto_id","parent":"proyectos","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON ficha_firmas;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON ficha_firmas
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"ficha_firmas","column":"ficha_id","parent":"fichas_monitoreo","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON informes;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON informes
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"informes","column":"proyecto_id","parent":"proyectos","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON informe_versiones;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON informe_versiones
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"informe_versiones","column":"informe_id","parent":"informes","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON cadenas_custodia;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON cadenas_custodia
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"cadenas_custodia","column":"proyecto_id","parent":"proyectos","key":"id","type":"uuid"},{"table":"cadenas_custodia","column":"agente_id","parent":"agentes_monitoreo","key":"id","type":"uuid"},{"table":"cadenas_custodia","column":"sede_id","parent":"sedes_mineras","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON cadena_custodia_items;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON cadena_custodia_items
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"cadena_custodia_items","column":"cadena_custodia_id","parent":"cadenas_custodia","key":"id","type":"uuid"},{"table":"cadena_custodia_items","column":"ficha_id","parent":"fichas_monitoreo","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON equipos_fuente_vibracion;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON equipos_fuente_vibracion
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[]');

DROP TRIGGER IF EXISTS ht20_tenant ON gas_importaciones;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON gas_importaciones
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"gas_importaciones","column":"programa_id","parent":"programas","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON gas_lecturas;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON gas_lecturas
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"gas_lecturas","column":"programa_id","parent":"programas","key":"id","type":"uuid"},{"table":"gas_lecturas","column":"importacion_id","parent":"gas_importaciones","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON gas_lectura_fuentes;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON gas_lectura_fuentes
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"gas_lectura_fuentes","column":"lectura_id","parent":"gas_lecturas","key":"id","type":"bigint"},{"table":"gas_lectura_fuentes","column":"importacion_id","parent":"gas_importaciones","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON gas_justificaciones;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON gas_justificaciones
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"gas_justificaciones","column":"programa_id","parent":"programas","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON gas_alarma_justificaciones;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON gas_alarma_justificaciones
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"gas_alarma_justificaciones","column":"programa_id","parent":"programas","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON gas_registro_seguridad;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON gas_registro_seguridad
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"gas_registro_seguridad","column":"programa_id","parent":"programas","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON gas_umbrales;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON gas_umbrales
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"gas_umbrales","column":"programa_id","parent":"programas","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON gas_analisis_ia;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON gas_analisis_ia
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"gas_analisis_ia","column":"programa_id","parent":"programas","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON gas_detectores;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON gas_detectores
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"gas_detectores","column":"programa_id","parent":"programas","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON horas_extra_solicitudes;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON horas_extra_solicitudes
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"horas_extra_solicitudes","column":"personal_id","parent":"personal","key":"id","type":"uuid"},{"table":"horas_extra_solicitudes","column":"proyecto_id","parent":"proyectos","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON personal_historial_disponibilidad;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON personal_historial_disponibilidad
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"personal_historial_disponibilidad","column":"personal_id","parent":"personal","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON ausencias;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON ausencias
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"ausencias","column":"personal_id","parent":"personal","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON tipos_habilitacion;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON tipos_habilitacion
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"tipos_habilitacion","column":"sede_minera_id","parent":"sedes_mineras","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON personal_habilitaciones;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON personal_habilitaciones
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"personal_habilitaciones","column":"personal_id","parent":"personal","key":"id","type":"uuid"},{"table":"personal_habilitaciones","column":"tipo_habilitacion_id","parent":"tipos_habilitacion","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON jornadas_campo;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON jornadas_campo
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"jornadas_campo","column":"personal_id","parent":"personal","key":"id","type":"uuid"},{"table":"jornadas_campo","column":"proyecto_id","parent":"proyectos","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON personal_sap;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON personal_sap
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[]');

DROP TRIGGER IF EXISTS ht20_tenant ON ajustes_descanso;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON ajustes_descanso
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"ajustes_descanso","column":"personal_id","parent":"personal","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON clientes;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON clientes
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"clientes","column":"programa_id","parent":"programas","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON sedes_mineras;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON sedes_mineras
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"sedes_mineras","column":"programa_id","parent":"programas","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON sedes_config_mensual;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON sedes_config_mensual
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"sedes_config_mensual","column":"sede_minera_id","parent":"sedes_mineras","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON agentes_monitoreo;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON agentes_monitoreo
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"agentes_monitoreo","column":"programa_id","parent":"programas","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON contadores_codigo_proyecto;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON contadores_codigo_proyecto
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"contadores_codigo_proyecto","column":"programa_id","parent":"programas","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON proyectos;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON proyectos
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"proyectos","column":"cliente_id","parent":"clientes","key":"id","type":"uuid"},{"table":"proyectos","column":"sede_minera_id","parent":"sedes_mineras","key":"id","type":"uuid"},{"table":"proyectos","column":"programa_id","parent":"programas","key":"id","type":"uuid"},{"table":"proyectos","column":"encargado_personal_id","parent":"personal","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON proyecto_personal;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON proyecto_personal
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"proyecto_personal","column":"proyecto_id","parent":"proyectos","key":"id","type":"uuid"},{"table":"proyecto_personal","column":"personal_id","parent":"personal","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON proyectos_historial;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON proyectos_historial
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"proyectos_historial","column":"proyecto_id","parent":"proyectos","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON proyecto_metas_monitoreo;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON proyecto_metas_monitoreo
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"proyecto_metas_monitoreo","column":"proyecto_id","parent":"proyectos","key":"id","type":"uuid"},{"table":"proyecto_metas_monitoreo","column":"agente_id","parent":"agentes_monitoreo","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON cronograma_bloques;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON cronograma_bloques
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"cronograma_bloques","column":"proyecto_id","parent":"proyectos","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON cronograma_dias;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON cronograma_dias
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"cronograma_dias","column":"proyecto_id","parent":"proyectos","key":"id","type":"uuid"},{"table":"cronograma_dias","column":"regimen_id","parent":"regimenes_laborales","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON proyecto_sustentos;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON proyecto_sustentos
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"proyecto_sustentos","column":"proyecto_id","parent":"proyectos","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON regimenes_laborales;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON regimenes_laborales
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[]');

DROP TRIGGER IF EXISTS ht20_tenant ON proyecto_alcance_servicio;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON proyecto_alcance_servicio
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"proyecto_alcance_servicio","column":"proyecto_id","parent":"proyectos","key":"id","type":"uuid"}]');

DROP TRIGGER IF EXISTS ht20_tenant ON proyecto_alcance_agentes;
CREATE TRIGGER ht20_tenant BEFORE INSERT OR UPDATE ON proyecto_alcance_agentes
  FOR EACH ROW EXECUTE FUNCTION ht20_asignar_tenant('[{"table":"proyecto_alcance_agentes","column":"proyecto_id","parent":"proyectos","key":"id","type":"uuid"},{"table":"proyecto_alcance_agentes","column":"agente_id","parent":"agentes_monitoreo","key":"id","type":"uuid"}]');

COMMIT;
