-- HU-42 / SIG-658..660. Sin valores normativos iniciales: pendientes de fuente aprobada por el PO.
CREATE TABLE IF NOT EXISTS public.lmp_normas_globales (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), codigo varchar(80) NOT NULL, version varchar(80) NOT NULL,
 agente_clave varchar(60) NOT NULL, parametro varchar(100) NOT NULL, campo varchar(100) NOT NULL,
 unidad varchar(30) NOT NULL, comparador varchar(10) NOT NULL, valor numeric(20,8) NOT NULL,
 fuente text NOT NULL, activo boolean NOT NULL DEFAULT true, creado_en timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT uq_lmp_norma_version UNIQUE(codigo,version,agente_clave,campo),
 CONSTRAINT ck_lmp_norma_valor CHECK(valor NOT IN ('NaN'::numeric,'Infinity'::numeric,'-Infinity'::numeric)),
 CONSTRAINT ck_lmp_comparador CHECK(comparador IN ('maximo','minimo'))
);
CREATE TABLE IF NOT EXISTS public.lmp_configuraciones (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES organizaciones(id) ON DELETE RESTRICT,
 agente_id uuid NOT NULL, norma_id uuid NOT NULL REFERENCES lmp_normas_globales(id),
 campo varchar(100) NOT NULL, valor numeric(20,8) NOT NULL, activo boolean NOT NULL DEFAULT true,
 CONSTRAINT uq_lmp_configuraciones_id_tenant UNIQUE(id,tenant_id),
 CONSTRAINT fk_lmp_configuraciones_agente_id_tenant FOREIGN KEY(agente_id,tenant_id) REFERENCES agentes_monitoreo(id,tenant_id),
 CONSTRAINT uq_lmp_configuracion_campo UNIQUE(tenant_id,agente_id,campo),
 CONSTRAINT ck_lmp_configuracion_valor CHECK(valor NOT IN ('NaN'::numeric,'Infinity'::numeric,'-Infinity'::numeric))
);
CREATE TABLE IF NOT EXISTS public.lmp_evaluaciones (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES organizaciones(id) ON DELETE RESTRICT,
 ficha_id uuid NOT NULL, aprobacion_id uuid NOT NULL, configuracion_id uuid NOT NULL REFERENCES lmp_configuraciones(id),
 estado varchar(30) NOT NULL, detalle jsonb NOT NULL, creado_en timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT uq_lmp_evaluaciones_id_tenant UNIQUE(id,tenant_id),
 CONSTRAINT fk_lmp_evaluaciones_ficha_id_tenant FOREIGN KEY(ficha_id,tenant_id) REFERENCES fichas_monitoreo(id,tenant_id),
 CONSTRAINT fk_lmp_evaluaciones_aprobacion_id_tenant FOREIGN KEY(aprobacion_id,tenant_id) REFERENCES historial_ficha(id,tenant_id),
 CONSTRAINT fk_lmp_evaluaciones_configuracion_id_tenant FOREIGN KEY(configuracion_id,tenant_id) REFERENCES lmp_configuraciones(id,tenant_id),
 CONSTRAINT uq_lmp_evaluacion_aprobacion UNIQUE(aprobacion_id,configuracion_id),
 CONSTRAINT ck_lmp_evaluacion_estado CHECK(estado IN ('excedido','conforme','sin_resultado','unidad_incompatible'))
);
CREATE INDEX IF NOT EXISTS idx_lmp_configuraciones_tenant ON lmp_configuraciones(tenant_id);
CREATE INDEX IF NOT EXISTS idx_lmp_evaluaciones_tenant ON lmp_evaluaciones(tenant_id);
CREATE INDEX IF NOT EXISTS idx_lmp_evaluaciones_reporte ON lmp_evaluaciones(tenant_id,estado,creado_en);

ALTER TABLE lmp_normas_globales ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS lmp_catalogo_lectura ON lmp_normas_globales;
CREATE POLICY lmp_catalogo_lectura ON lmp_normas_globales FOR SELECT TO PUBLIC USING(true);
DO $rls$
DECLARE t text;
BEGIN
 IF to_regprocedure('public.sigma_tenant_permitido(uuid)') IS NOT NULL THEN
  FOREACH t IN ARRAY ARRAY['lmp_configuraciones','lmp_evaluaciones'] LOOP
   EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
   EXECUTE format('DROP POLICY IF EXISTS tenant_aislamiento ON public.%I',t);
   EXECUTE format('CREATE POLICY tenant_aislamiento ON public.%I FOR ALL TO PUBLIC USING(public.sigma_tenant_permitido(tenant_id)) WITH CHECK(public.sigma_tenant_permitido(tenant_id))',t);
   EXECUTE format('DROP POLICY IF EXISTS plataforma_total ON public.%I',t);
   EXECUTE format('CREATE POLICY plataforma_total ON public.%I TO sigma_plataforma USING(true) WITH CHECK(true)',t);
   EXECUTE format('GRANT SELECT, INSERT, UPDATE ON public.%I TO sigma_app,sigma_plataforma',t);
  END LOOP;
  DROP POLICY IF EXISTS plataforma_total ON lmp_normas_globales;
  CREATE POLICY plataforma_total ON lmp_normas_globales TO sigma_plataforma USING(true) WITH CHECK(true);
  GRANT SELECT ON lmp_normas_globales TO sigma_app;
  GRANT SELECT,INSERT,UPDATE ON lmp_normas_globales TO sigma_plataforma;
  REVOKE INSERT,UPDATE,DELETE ON lmp_normas_globales FROM sigma_app;
  REVOKE UPDATE,DELETE ON lmp_evaluaciones FROM sigma_app;
 END IF;
END $rls$;

-- Nuevo evento de HU-40: configuración y preferencias independientes.
DO $eventos$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['notificacion_reglas','notificacion_preferencias','notificacion_eventos'] LOOP
  EXECUTE format('ALTER TABLE %I DROP CONSTRAINT IF EXISTS %I',t,'ck_'||t||'_evento');
  EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK(evento IN (''calibracion'',''emo'',''ficha_observada'',''ficha_aprobada'',''ficha_excedencia''))',t,'ck_'||t||'_evento');
 END LOOP;
END $eventos$;


-- Los valores publicados no se editan: toda corrección exige una versión nueva.
CREATE OR REPLACE FUNCTION public.lmp_norma_version_inmutable() RETURNS trigger
LANGUAGE plpgsql AS $norma$
BEGIN
 IF (to_jsonb(NEW)-'activo') IS DISTINCT FROM (to_jsonb(OLD)-'activo') THEN
  RAISE EXCEPTION 'LMP: registre una nueva versión para cambiar la normativa.' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $norma$;
DROP TRIGGER IF EXISTS lmp_norma_inmutable ON public.lmp_normas_globales;
CREATE TRIGGER lmp_norma_inmutable BEFORE UPDATE ON public.lmp_normas_globales
FOR EACH ROW EXECUTE FUNCTION public.lmp_norma_version_inmutable();

