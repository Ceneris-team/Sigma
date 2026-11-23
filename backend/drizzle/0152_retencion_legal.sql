-- HU-SA65. Ninguna política se activa ni se inventa un plazo legal al migrar.
CREATE TABLE IF NOT EXISTS retencion_politicas (
  programa_id uuid NOT NULL REFERENCES programas(id) ON DELETE CASCADE,
  tipo varchar(20) NOT NULL CHECK (tipo IN ('fichas','fotos','documentos')),
  dias integer NOT NULL CHECK (dias BETWEEN 1 AND 36500),
  activa boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1,
  actualizado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (programa_id,tipo)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS retencion_bloqueos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  programa_id uuid NOT NULL REFERENCES programas(id) ON DELETE CASCADE,
  tipo varchar(20) CHECK (tipo IN ('fichas','fotos','documentos')),
  fuente varchar(70), recurso_id uuid, proyecto_id uuid,
  motivo text NOT NULL CHECK (length(btrim(motivo)) BETWEEN 3 AND 2000),
  creado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en timestamptz NOT NULL DEFAULT now(),
  liberado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  liberado_en timestamptz, motivo_liberacion text,
  CHECK ((fuente IS NULL) = (recurso_id IS NULL)),
  CHECK (fuente IS NULL OR (tipo IS NOT NULL AND proyecto_id IS NULL)),
  CHECK ((liberado_en IS NULL AND motivo_liberacion IS NULL) OR
    (liberado_en IS NOT NULL AND length(btrim(motivo_liberacion)) BETWEEN 3 AND 2000))
);
CREATE INDEX IF NOT EXISTS idx_retencion_bloqueos_activos ON retencion_bloqueos(programa_id) WHERE liberado_en IS NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS retencion_recursos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  programa_id uuid NOT NULL REFERENCES programas(id) ON DELETE CASCADE,
  tipo varchar(20) NOT NULL CHECK (tipo IN ('fichas','fotos','documentos')),
  fuente varchar(70) NOT NULL, recurso_id uuid NOT NULL,
  nombre text NOT NULL, fecha_base timestamptz NOT NULL,
  ancestros uuid[] NOT NULL DEFAULT '{}', urls text[] NOT NULL DEFAULT '{}',
  eliminado_en timestamptz,
  UNIQUE (fuente,recurso_id)
);
CREATE INDEX IF NOT EXISTS idx_retencion_recursos_vivos ON retencion_recursos(programa_id,tipo,fecha_base) WHERE eliminado_en IS NULL;
CREATE INDEX IF NOT EXISTS idx_retencion_recursos_ancestros ON retencion_recursos USING gin(ancestros);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS retencion_ejecuciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  programa_id uuid NOT NULL REFERENCES programas(id) ON DELETE CASCADE,
  origen varchar(10) NOT NULL CHECK (origen IN ('cron','manual')),
  usuario_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  inicio timestamptz NOT NULL DEFAULT now(), fin timestamptz,
  candidatos integer NOT NULL DEFAULT 0, eliminados integer NOT NULL DEFAULT 0,
  bloqueados integer NOT NULL DEFAULT 0, errores integer NOT NULL DEFAULT 0,
  detalle_error text
);
CREATE INDEX IF NOT EXISTS idx_retencion_ejecuciones_programa ON retencion_ejecuciones(programa_id,inicio DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS retencion_archivos_pendientes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recurso_registro_id uuid NOT NULL REFERENCES retencion_recursos(id) ON DELETE CASCADE,
  programa_id uuid NOT NULL REFERENCES programas(id) ON DELETE CASCADE,
  url text NOT NULL,
  estado varchar(20) NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','eliminado','ausente','error')),
  intentos integer NOT NULL DEFAULT 0,
  ultimo_error text, creado_en timestamptz NOT NULL DEFAULT now(), procesado_en timestamptz,
  UNIQUE(recurso_registro_id,url)
);
CREATE INDEX IF NOT EXISTS idx_retencion_archivos_cola ON retencion_archivos_pendientes(creado_en) WHERE estado IN ('pendiente','error');
--> statement-breakpoint
-- Solo URLs locales: nunca se descargan ni se eliminan objetos remotos.
CREATE OR REPLACE FUNCTION retencion_urls(dato jsonb) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE(array_agg(DISTINCT x #>> '{}'), '{}')
  FROM jsonb_path_query(dato, '$.** ? (@.type() == "string")') x
  WHERE (x #>> '{}') LIKE '/uploads/%'
$$;
--> statement-breakpoint
-- Registro explícito de los tipos gestionados y su dueño real. Se excluyen
-- certificados compartidos sin programa: no se infiere su organización.
CREATE OR REPLACE VIEW retencion_recursos_vivos AS
SELECT p.programa_id, 'fichas'::varchar(20) tipo, 'fichas_monitoreo'::varchar(70) fuente, f.id recurso_id,
  COALESCE(f.codigo_cadena,f.id::text)::text nombre, f.created_at fecha_base,
  ARRAY[f.proyecto_id]::uuid[] ancestros, retencion_urls(to_jsonb(f)) urls
FROM fichas_monitoreo f JOIN proyectos p ON p.id=f.proyecto_id
UNION ALL
SELECT p.programa_id,'fotos','ficha_fotos',a.id,COALESCE(a.foto_nombre,a.id::text),a.created_at,
  ARRAY[f.proyecto_id,a.ficha_id],ARRAY[a.foto_url] FROM ficha_fotos a JOIN fichas_monitoreo f ON f.id=a.ficha_id JOIN proyectos p ON p.id=f.proyecto_id
UNION ALL
SELECT p.programa_id,'documentos','ficha_archivos_equipo',a.id,a.archivo_nombre,a.created_at,
  ARRAY[f.proyecto_id,f.id],array_remove(ARRAY[a.archivo_url,a.grafica_url],NULL)
FROM ficha_archivos_equipo a JOIN fichas_monitoreo f ON f.id=a.ficha_id JOIN proyectos p ON p.id=f.proyecto_id
UNION ALL
SELECT p.programa_id,'documentos','ficha_firmas',a.id,COALESCE(a.nombre_firmante,a.id::text),a.created_at,
  ARRAY[f.proyecto_id,f.id],array_remove(ARRAY[a.firma_imagen_url],NULL)
FROM ficha_firmas a JOIN fichas_monitoreo f ON f.id=a.ficha_id JOIN proyectos p ON p.id=f.proyecto_id
UNION ALL
SELECT p.programa_id,'documentos','informes',i.id,i.titulo,i.created_at,ARRAY[i.proyecto_id],'{}'::text[]
FROM informes i JOIN proyectos p ON p.id=i.proyecto_id
UNION ALL
SELECT p.programa_id,'documentos','informe_versiones',v.id,v.archivo_nombre,v.created_at,
  ARRAY[i.proyecto_id,i.id],ARRAY[v.archivo_url]
FROM informe_versiones v JOIN informes i ON i.id=v.informe_id JOIN proyectos p ON p.id=i.proyecto_id
UNION ALL
SELECT p.programa_id,'documentos','cadenas_custodia',c.id,c.codigo,c.created_at,
  ARRAY[c.proyecto_id],array_remove(ARRAY[c.archivo_pdf_url],NULL)
FROM cadenas_custodia c JOIN proyectos p ON p.id=c.proyecto_id
UNION ALL
SELECT p.programa_id,'documentos','cadena_custodia_items',a.id,a.id::text,a.created_at,
  ARRAY[c.proyecto_id,c.id,a.ficha_id],'{}'::text[]
FROM cadena_custodia_items a JOIN cadenas_custodia c ON c.id=a.cadena_custodia_id JOIN proyectos p ON p.id=c.proyecto_id
UNION ALL
SELECT p.programa_id,'documentos','proyecto_sustentos',a.id,a.doc_nombre,a.created_at,ARRAY[a.proyecto_id],ARRAY[a.doc_url]
FROM proyecto_sustentos a JOIN proyectos p ON p.id=a.proyecto_id
UNION ALL
SELECT p.programa_id,'documentos','proyecto_headcount_importaciones',a.id,a.nombre_original,a.created_at,
  ARRAY[a.proyecto_id],ARRAY[a.archivo_url]
FROM proyecto_headcount_importaciones a JOIN proyectos p ON p.id=a.proyecto_id
UNION ALL
SELECT e.programa_id,'documentos','certificados_calibracion',c.id,c.numero_certificado,c.created_at,
  ARRAY[e.id],ARRAY[c.archivo_pdf_url] FROM certificados_calibracion c JOIN equipos e ON e.id=c.equipo_id WHERE e.programa_id IS NOT NULL
UNION ALL
SELECT a.programa_id,'documentos','gas_archivos_originales',a.id,a.nombre_archivo,a.created_at,'{}'::uuid[],'{}'::text[]
FROM gas_archivos_originales a
UNION ALL
SELECT p.programa_id,'documentos','proyecto_documento',p.id,COALESCE(p.sustento_doc_nombre,p.id::text),p.updated_at,
  ARRAY[p.id],ARRAY[p.sustento_doc_url] FROM proyectos p WHERE p.sustento_doc_url IS NOT NULL;
--> statement-breakpoint
INSERT INTO retencion_recursos(programa_id,tipo,fuente,recurso_id,nombre,fecha_base,ancestros,urls)
SELECT programa_id,tipo,fuente,recurso_id,nombre,fecha_base,ancestros,urls FROM retencion_recursos_vivos WHERE programa_id IS NOT NULL
ON CONFLICT(fuente,recurso_id) DO NOTHING;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION retencion_bloqueado(p_programa uuid,p_tipo text,p_fuente text,p_recurso uuid,p_ancestros uuid[])
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM retencion_bloqueos h WHERE h.programa_id=p_programa AND h.liberado_en IS NULL
   AND (h.proyecto_id IS NULL OR h.proyecto_id=ANY(p_ancestros))
   AND ((h.recurso_id IS NOT NULL AND h.recurso_id=ANY(p_ancestros)) OR
     ((h.tipo IS NULL OR h.tipo=p_tipo) AND
       (h.recurso_id IS NULL OR (h.fuente=p_fuente AND h.recurso_id=p_recurso)))))
$$;
--> statement-breakpoint
-- Un mismo cerrojo transaccional serializa hold, purga y borrado físico.
CREATE OR REPLACE FUNCTION retencion_cerrojo() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN PERFORM pg_advisory_xact_lock(69365023); RETURN COALESCE(NEW,OLD); END $$;
DROP TRIGGER IF EXISTS retencion_cerrojo_bloqueos ON retencion_bloqueos;
CREATE TRIGGER retencion_cerrojo_bloqueos BEFORE INSERT OR UPDATE OR DELETE ON retencion_bloqueos
  FOR EACH ROW EXECUTE FUNCTION retencion_cerrojo();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION retencion_comprobar_borrado() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r retencion_recursos%ROWTYPE; afecta boolean; cambio boolean:=false;
BEGIN
  PERFORM pg_advisory_xact_lock(69365023);
  IF TG_OP='INSERT' THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' THEN
    IF TG_TABLE_NAME='gas_archivos_originales' THEN
      cambio := OLD.contenido IS DISTINCT FROM NEW.contenido OR OLD.sha256 IS DISTINCT FROM NEW.sha256
        OR OLD.programa_id IS DISTINCT FROM NEW.programa_id;
    ELSIF TG_TABLE_NAME='proyectos' THEN
      cambio := OLD.sustento_doc_url IS DISTINCT FROM NEW.sustento_doc_url OR OLD.programa_id IS DISTINCT FROM NEW.programa_id;
    ELSE
      cambio := retencion_urls(to_jsonb(OLD)) IS DISTINCT FROM retencion_urls(to_jsonb(NEW))
        OR (to_jsonb(OLD)->'ficha_id') IS DISTINCT FROM (to_jsonb(NEW)->'ficha_id')
        OR (to_jsonb(OLD)->'proyecto_id') IS DISTINCT FROM (to_jsonb(NEW)->'proyecto_id')
        OR (to_jsonb(OLD)->'informe_id') IS DISTINCT FROM (to_jsonb(NEW)->'informe_id')
        OR (to_jsonb(OLD)->'equipo_id') IS DISTINCT FROM (to_jsonb(NEW)->'equipo_id');
      cambio := cambio OR (to_jsonb(OLD)->'programa_id') IS DISTINCT FROM (to_jsonb(NEW)->'programa_id');
    END IF;
    IF NOT cambio THEN RETURN NEW; END IF;
  END IF;
  PERFORM pg_advisory_xact_lock(69365023);
  IF TG_TABLE_NAME='programas' THEN
    IF EXISTS(SELECT 1 FROM retencion_bloqueos WHERE programa_id=OLD.id AND liberado_en IS NULL) THEN
      RAISE EXCEPTION 'RETENCION_LEGAL: La organización tiene una retención legal activa.' USING ERRCODE='P0001';
    END IF;
    RETURN OLD;
  END IF;
  FOR r IN SELECT * FROM retencion_recursos WHERE eliminado_en IS NULL
    AND ((fuente=TG_TABLE_NAME AND recurso_id=OLD.id)
      OR (TG_TABLE_NAME='proyectos' AND fuente='proyecto_documento' AND recurso_id=OLD.id)
      OR OLD.id=ANY(ancestros))
  LOOP
    IF retencion_bloqueado(r.programa_id,r.tipo,r.fuente,r.recurso_id,r.ancestros) THEN
      RAISE EXCEPTION 'RETENCION_LEGAL: El recurso o sus documentos están protegidos por una retención legal.' USING ERRCODE='P0001';
    END IF;
  END LOOP;
  -- Aunque no tenga recursos registrados, un proyecto queda protegido por
  -- holds de organización/proyecto y no puede borrar esos holds en cascada.
  IF TG_TABLE_NAME='proyectos' THEN
    IF EXISTS(SELECT 1 FROM retencion_bloqueos h
      WHERE h.programa_id=OLD.programa_id AND h.liberado_en IS NULL
        AND h.recurso_id IS NULL AND (h.proyecto_id IS NULL OR h.proyecto_id=OLD.id)) THEN
      RAISE EXCEPTION 'RETENCION_LEGAL: El proyecto está protegido por una retención legal.' USING ERRCODE='P0001';
    END IF;
  END IF;
  IF TG_OP='UPDATE' THEN RETURN NEW; END IF;
  RETURN OLD;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION retencion_sincronizar() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v record; r retencion_recursos%ROWTYPE; src text; actor uuid; url text;
BEGIN
  src := CASE WHEN TG_TABLE_NAME='proyectos' THEN 'proyecto_documento' ELSE TG_TABLE_NAME END;
  actor := NULLIF(current_setting('sigma.retencion_actor',true),'')::uuid;
  IF TG_OP='DELETE' THEN
    SELECT * INTO r FROM retencion_recursos WHERE fuente=src AND recurso_id=OLD.id AND eliminado_en IS NULL;
    IF FOUND THEN
      UPDATE retencion_recursos SET eliminado_en=clock_timestamp() WHERE id=r.id;
      FOREACH url IN ARRAY r.urls LOOP
        IF url LIKE '/uploads/%' THEN
          INSERT INTO retencion_archivos_pendientes(recurso_registro_id,programa_id,url)
            VALUES(r.id,r.programa_id,url) ON CONFLICT DO NOTHING;
        END IF;
      END LOOP;
      INSERT INTO auditoria_acciones(usuario_id,accion,tabla_afectada,registro_id,datos_antes,created_at)
        VALUES(actor,'retencion.eliminar',src,OLD.id,jsonb_build_object('programaId',r.programa_id,
          'tipo',r.tipo,'recursoId',r.recurso_id,'usuarioId',actor,'ejecucionId',NULLIF(current_setting('sigma.retencion_ejecucion',true),''),
          'origen',COALESCE(NULLIF(current_setting('sigma.retencion_origen',true),''),'manual_o_cascada')),clock_timestamp());
    END IF;
    RETURN OLD;
  END IF;
  SELECT * INTO v FROM retencion_recursos_vivos WHERE fuente=src AND recurso_id=NEW.id;
  IF FOUND AND v.programa_id IS NOT NULL THEN
    SELECT * INTO r FROM retencion_recursos WHERE fuente=src AND recurso_id=NEW.id;
    IF FOUND THEN
      FOREACH url IN ARRAY r.urls LOOP
        IF NOT url=ANY(v.urls) THEN
          INSERT INTO retencion_archivos_pendientes(recurso_registro_id,programa_id,url)
            VALUES(r.id,r.programa_id,url) ON CONFLICT DO NOTHING;
        END IF;
      END LOOP;
    END IF;
    INSERT INTO retencion_recursos(programa_id,tipo,fuente,recurso_id,nombre,fecha_base,ancestros,urls)
      VALUES(v.programa_id,v.tipo,v.fuente,v.recurso_id,v.nombre,v.fecha_base,v.ancestros,v.urls)
      ON CONFLICT(fuente,recurso_id) DO UPDATE SET programa_id=EXCLUDED.programa_id,nombre=EXCLUDED.nombre,
        fecha_base=EXCLUDED.fecha_base,ancestros=EXCLUDED.ancestros,urls=EXCLUDED.urls,eliminado_en=NULL;
  ELSIF TG_TABLE_NAME='proyectos' THEN
    -- Limpiar el documento directo de un proyecto no elimina el proyecto.
    SELECT * INTO r FROM retencion_recursos WHERE fuente=src AND recurso_id=NEW.id AND eliminado_en IS NULL;
    IF FOUND THEN
      UPDATE retencion_recursos SET eliminado_en=clock_timestamp() WHERE id=r.id;
      FOREACH url IN ARRAY r.urls LOOP
        INSERT INTO retencion_archivos_pendientes(recurso_registro_id,programa_id,url)
          VALUES(r.id,r.programa_id,url) ON CONFLICT DO NOTHING;
      END LOOP;
      INSERT INTO auditoria_acciones(usuario_id,accion,tabla_afectada,registro_id,datos_antes)
        VALUES(actor,'retencion.eliminar',src,NEW.id,jsonb_build_object('programaId',r.programa_id,'tipo',r.tipo,
          'recursoId',r.recurso_id,'usuarioId',actor,'ejecucionId',NULLIF(current_setting('sigma.retencion_ejecucion',true),'')));
    END IF;
  END IF;
  IF TG_TABLE_NAME IN ('proyectos','equipos','fichas_monitoreo','informes','cadenas_custodia') THEN
    INSERT INTO retencion_recursos(programa_id,tipo,fuente,recurso_id,nombre,fecha_base,ancestros,urls)
      SELECT programa_id,tipo,fuente,recurso_id,nombre,fecha_base,ancestros,urls
        FROM retencion_recursos_vivos WHERE NEW.id=ANY(ancestros) AND programa_id IS NOT NULL
      ON CONFLICT(fuente,recurso_id) DO UPDATE SET programa_id=EXCLUDED.programa_id,
        ancestros=EXCLUDED.ancestros,urls=EXCLUDED.urls,eliminado_en=NULL;
    -- Dejar de gestionar certificados que pasan al catálogo compartido;
    -- nunca purgarlos por la política de su organización anterior.
    IF TG_TABLE_NAME='equipos' THEN
      IF NEW.programa_id IS NULL THEN
        UPDATE retencion_recursos SET eliminado_en=clock_timestamp()
          WHERE fuente='certificados_calibracion' AND NEW.id=ANY(ancestros) AND eliminado_en IS NULL;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
DO $$ DECLARE tabla text; BEGIN
  FOREACH tabla IN ARRAY ARRAY['fichas_monitoreo','ficha_fotos','ficha_archivos_equipo','ficha_firmas','informes',
    'informe_versiones','cadenas_custodia','cadena_custodia_items','proyecto_sustentos',
    'proyecto_headcount_importaciones','certificados_calibracion','gas_archivos_originales','proyectos','equipos'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS retencion_proteger ON %I',tabla);
    EXECUTE format('CREATE TRIGGER retencion_proteger BEFORE INSERT OR DELETE OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION retencion_comprobar_borrado()',tabla);
    EXECUTE format('DROP TRIGGER IF EXISTS retencion_registrar ON %I',tabla);
    EXECUTE format('CREATE TRIGGER retencion_registrar AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION retencion_sincronizar()',tabla);
  END LOOP;
  DROP TRIGGER IF EXISTS retencion_proteger ON programas;
  CREATE TRIGGER retencion_proteger BEFORE DELETE ON programas FOR EACH ROW EXECUTE FUNCTION retencion_comprobar_borrado();
END $$;
--> statement-breakpoint
-- También se serializan las referencias compartidas que pueden mantener un
-- archivo en uso aunque su documento original haya vencido.
DROP TRIGGER IF EXISTS retencion_referencia ON usuarios;
CREATE TRIGGER retencion_referencia BEFORE INSERT OR UPDATE ON usuarios
  FOR EACH ROW EXECUTE FUNCTION retencion_cerrojo();
DROP TRIGGER IF EXISTS retencion_referencia ON programas;
CREATE TRIGGER retencion_referencia BEFORE INSERT OR UPDATE ON programas
  FOR EACH ROW EXECUTE FUNCTION retencion_cerrojo();
