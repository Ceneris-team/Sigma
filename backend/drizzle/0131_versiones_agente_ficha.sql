-- HU-26: definición inmutable y vínculo permanente de cada ficha.
CREATE TABLE IF NOT EXISTS agente_definicion_versiones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES organizaciones(id),
  programa_id uuid NOT NULL,
  agente_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  definicion jsonb NOT NULL CHECK (jsonb_typeof(definicion) = 'object'),
  creado_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  autor_nombre text NOT NULL,
  motivo text NOT NULL CHECK (btrim(motivo) <> ''),
  origen varchar(20) NOT NULL CHECK (origen IN ('linea_base','publicacion')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (agente_id, version),
  UNIQUE (id, agente_id, tenant_id),
  UNIQUE (id, tenant_id),
  FOREIGN KEY (programa_id, tenant_id) REFERENCES programas(id, tenant_id) ON DELETE CASCADE,
  FOREIGN KEY (agente_id, tenant_id) REFERENCES agentes_monitoreo(id, tenant_id)
);
CREATE INDEX IF NOT EXISTS idx_agente_definicion_versiones_tenant ON agente_definicion_versiones(tenant_id);
CREATE INDEX IF NOT EXISTS idx_agente_definicion_versiones_busqueda ON agente_definicion_versiones(programa_id,agente_id,version DESC);

-- Los formularios actuales son motores de código. Se conserva su identidad;
-- no se atribuye una versión histórica que nunca se registró.
CREATE OR REPLACE FUNCTION definicion_agente_actual(a agentes_monitoreo) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
 SELECT jsonb_build_object('clave',a.clave,'nombre',a.nombre,'descripcion',a.descripcion,
   'tipoReferencia',a.tipo_referencia,'metaPuntosPorDia',a.meta_puntos_por_dia,
   'motor','formularios-codigo-v1');
$$;
INSERT INTO agente_definicion_versiones (tenant_id,programa_id,agente_id,version,definicion,autor_nombre,motivo,origen)
SELECT tenant_id,programa_id,id,1,definicion_agente_actual(a),'Sistema · línea base',
 'Definición disponible al activar HU-26; no reconstruye versiones anteriores.','linea_base'
FROM agentes_monitoreo a ON CONFLICT (agente_id,version) DO NOTHING;

ALTER TABLE fichas_monitoreo ADD COLUMN IF NOT EXISTS agente_version_id uuid;
ALTER TABLE fichas_monitoreo ADD COLUMN IF NOT EXISTS agente_definicion jsonb;
UPDATE fichas_monitoreo f SET agente_version_id=v.id,
 agente_definicion=v.definicion || jsonb_build_object('version',v.version,'versionId',v.id,
   'autor',v.autor_nombre,'publicadaEn',v.created_at,'origen',v.origen)
FROM agente_definicion_versiones v WHERE v.agente_id=f.agente_id AND v.version=1 AND f.agente_version_id IS NULL;
ALTER TABLE fichas_monitoreo ALTER COLUMN agente_version_id SET NOT NULL;
ALTER TABLE fichas_monitoreo ALTER COLUMN agente_definicion SET NOT NULL;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_ficha_version_agente_tenant') THEN
  ALTER TABLE fichas_monitoreo ADD CONSTRAINT fk_ficha_version_agente_tenant
   FOREIGN KEY (agente_version_id,agente_id,tenant_id) REFERENCES agente_definicion_versiones(id,agente_id,tenant_id);
 END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_ficha_agente_version ON fichas_monitoreo(agente_version_id);

CREATE OR REPLACE FUNCTION proteger_version_agente() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' AND NOT EXISTS (SELECT 1 FROM programas WHERE id=OLD.programa_id) THEN RETURN OLD; END IF;
 -- Mantener FK ON DELETE SET NULL de usuarios sin perder el nombre del autor.
 IF TG_OP='UPDATE' AND OLD.creado_por IS NOT NULL AND NEW.creado_por IS NULL
   AND NOT EXISTS (SELECT 1 FROM usuarios WHERE id=OLD.creado_por)
   AND (to_jsonb(NEW)-'creado_por')=(to_jsonb(OLD)-'creado_por') THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'La definición publicada es inmutable; publique una nueva versión';
END $$;
DROP TRIGGER IF EXISTS hu26_version_inmutable ON agente_definicion_versiones;
CREATE TRIGGER hu26_version_inmutable BEFORE UPDATE OR DELETE ON agente_definicion_versiones FOR EACH ROW EXECUTE FUNCTION proteger_version_agente();

CREATE OR REPLACE FUNCTION capturar_version_agente_ficha() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v agente_definicion_versiones; a agentes_monitoreo;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.agente_id IS DISTINCT FROM OLD.agente_id OR NEW.agente_version_id IS DISTINCT FROM OLD.agente_version_id
    OR NEW.agente_definicion IS DISTINCT FROM OLD.agente_definicion THEN
   RAISE EXCEPTION 'La ficha conserva su agente y definición originales';
  END IF;
  RETURN NEW;
 END IF;
 -- Misma cerradura que publicación: no hay carrera entre creación y publicación.
 SELECT * INTO a FROM agentes_monitoreo WHERE id=NEW.agente_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Agente inexistente'; END IF;
 SELECT * INTO v FROM agente_definicion_versiones WHERE agente_id=a.id ORDER BY version DESC LIMIT 1;
 IF NOT FOUND THEN
  INSERT INTO agente_definicion_versiones(tenant_id,programa_id,agente_id,version,definicion,autor_nombre,motivo,origen)
   VALUES(a.tenant_id,a.programa_id,a.id,1,definicion_agente_actual(a),'Sistema · línea base','Alta inicial del agente','linea_base') RETURNING * INTO v;
 END IF;
 -- El cliente no elige una revisión arbitraria ni puede falsificar su snapshot.
 IF NEW.agente_version_id IS NOT NULL AND NEW.agente_version_id<>v.id THEN RAISE EXCEPTION 'La nueva ficha debe usar la versión vigente'; END IF;
 NEW.agente_version_id:=v.id;
 NEW.agente_definicion:=v.definicion || jsonb_build_object('version',v.version,'versionId',v.id,
   'autor',v.autor_nombre,'publicadaEn',v.created_at,'origen',v.origen);
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS hu26_capturar_version ON fichas_monitoreo;
CREATE TRIGGER hu26_capturar_version BEFORE INSERT OR UPDATE ON fichas_monitoreo FOR EACH ROW EXECUTE FUNCTION capturar_version_agente_ficha();

CREATE OR REPLACE FUNCTION exigir_publicacion_agente() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.clave IS DISTINCT FROM OLD.clave OR NEW.programa_id IS DISTINCT FROM OLD.programa_id OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
  RAISE EXCEPTION 'La identidad y propiedad del agente no se pueden cambiar';
 END IF;
 IF definicion_agente_actual(NEW) IS DISTINCT FROM definicion_agente_actual(OLD)
  AND coalesce(current_setting('sigma.publicando_agente',true),'')<>NEW.id::text THEN
  RAISE EXCEPTION 'Los cambios de definición requieren publicar una nueva versión';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS hu26_exigir_publicacion ON agentes_monitoreo;
CREATE TRIGGER hu26_exigir_publicacion BEFORE UPDATE ON agentes_monitoreo FOR EACH ROW EXECUTE FUNCTION exigir_publicacion_agente();

CREATE OR REPLACE FUNCTION registrar_alta_version_agente() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO agente_definicion_versiones(tenant_id,programa_id,agente_id,version,definicion,autor_nombre,motivo,origen)
 VALUES(NEW.tenant_id,NEW.programa_id,NEW.id,1,definicion_agente_actual(NEW),'Sistema · línea base','Alta inicial del agente','linea_base')
 ON CONFLICT (agente_id,version) DO NOTHING;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS hu26_alta_version ON agentes_monitoreo;
CREATE TRIGGER hu26_alta_version AFTER INSERT ON agentes_monitoreo FOR EACH ROW EXECUTE FUNCTION registrar_alta_version_agente();
